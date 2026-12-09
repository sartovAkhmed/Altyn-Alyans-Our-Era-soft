"""Shift-list import (RULES 1.4, 1.6; SPEC 6): upload -> validate -> diff -> (correct rows) -> apply.

Apply: departures close stays, newcomers are created as employees, arrivals go through the allocation
engine (proposed stays + pending decisions). Re-applying the same data never duplicates stays.
"""

from __future__ import annotations

import hashlib
from collections import Counter, defaultdict

from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _

from apps.audit.services import log_action, snapshot
from apps.camps.models import Camp
from apps.core.exceptions import RuleViolation, ServiceError
from apps.core.materials import norm_sex, norm_shift, parse_date
from apps.housing import services as housing
from apps.housing.models import Stay, StayStatus
from apps.staff.models import Category, Department, Employee

from . import parser
from .messages import item
from .messages import render as render_msg
from .models import ImportBatch, ImportRow, ImportStatus, RowStatus

DIFF_FIELDS = ("full_name", "sex", "department", "position", "shift", "camp")
COMPARE_FIELDS = ("full_name", "sex", "department", "position", "shift", "camp", "date_from", "date_to", "note")
# Fallback ITR detection by position words, used only when no employee with the same position exists.
ITR_POSITION_WORDS = ("инженер", "начальник", "руковод", "специалист", "мастер", "директор", "главн", "заместител",
                      "геолог", "маркшейдер", "технолог", "энергетик", "механик участка")


# ---------------------------------------------------------------------------
# Lookups
# ---------------------------------------------------------------------------
class Directory:
    """In-memory lookups for validation (one query per table)."""

    def __init__(self):
        self.camps_by_name = {}
        for c in Camp.objects.all():
            self.camps_by_name[c.name.strip().lower()] = c
            self.camps_by_name[c.code.strip().lower()] = c
        self.camps_by_id = {c.id: c for c in self.camps_by_name.values()}
        self.employees = {e.tab_number: e for e in Employee.objects.select_related("department", "camp", "partner")}
        self.by_name = defaultdict(list)
        for e in self.employees.values():
            self.by_name[e.full_name.strip().lower()].append(e.tab_number)
        self.partner_tabs = defaultdict(set)
        for e in self.employees.values():
            if e.partner_id and e.partner:
                self.partner_tabs[e.tab_number].add(e.partner.tab_number)
        from apps.camps.models import Bed

        for a, b in Bed.objects.filter(partner_a__isnull=False, partner_b__isnull=False).values_list(
            "partner_a__tab_number", "partner_b__tab_number"
        ):
            self.partner_tabs[a].add(b)
            self.partner_tabs[b].add(a)

    def camp(self, value: str):
        return self.camps_by_name.get((value or "").strip().lower())


def normalize(raw: dict, directory: Directory) -> tuple[dict, list[dict]]:
    """Validate one row's values. Returns (normalized values, errors)."""
    errors = []
    data = {"tab_number": (raw.get("tab_number") or "").strip(), "full_name": " ".join((raw.get("full_name") or "").split()),
            "department": (raw.get("department") or "").strip(), "position": (raw.get("position") or "").strip(),
            "note": (raw.get("note") or "").strip()}
    if not data["tab_number"]:
        errors.append(item("tab_required", "tab_number"))
    sex = norm_sex(raw.get("sex") or "")
    if sex is None:
        errors.append(item("sex_invalid", "sex", value=raw.get("sex") or ""))
    data["sex"] = sex
    shift = norm_shift(raw.get("shift") or "")
    if shift is None:
        errors.append(item("shift_invalid", "shift", value=raw.get("shift") or ""))
    data["shift"] = shift
    camp = directory.camp(raw.get("camp") or "")
    if camp is None:
        errors.append(item("camp_unknown", "camp", value=raw.get("camp") or ""))
    data["camp_id"] = camp.id if camp else None
    data["camp"] = camp.name if camp else (raw.get("camp") or "")
    for f in ("date_from", "date_to"):
        value = raw.get(f) or ""
        d = parse_date(value)
        if d is None:
            errors.append(item("date_invalid", f, value=value))
        data[f] = d
    if data["date_from"] and data["date_to"] and data["date_to"] <= data["date_from"]:
        errors.append(item("date_order", "date_to"))
    return data, errors


def _system_values(emp: Employee) -> dict:
    return {
        "full_name": emp.full_name, "sex": emp.sex, "department": emp.department.name if emp.department_id else "",
        "position": emp.position, "shift": emp.shift, "camp": emp.camp.name,
    }


# ---------------------------------------------------------------------------
# Upload
# ---------------------------------------------------------------------------
def upload(file_name: str, content: bytes, actor) -> ImportBatch:
    file_hash = hashlib.sha256(content).hexdigest()
    parsed = parser.parse_workbook(content, file_name)
    with transaction.atomic():
        batch = ImportBatch.objects.create(
            file_name=file_name[:255], file_hash=file_hash, shift_date=parsed.shift_date,
            uploaded_by=actor if getattr(actor, "pk", None) else None,
        )
        if parsed.file_errors:
            batch.status = ImportStatus.REJECTED
            batch.file_errors = [{"code": e["code"], "params": e["params"], "text": render_msg(e["code"], e["params"])}
                                 for e in parsed.file_errors]
            batch.stats = {"arrival": 0, "departure": 0, "errors": len(batch.file_errors), "warnings": 0,
                           "newcomers": 0, "changed": 0, "unchanged": 0}
            batch.save()
            log_action(actor, "import.rejected", batch, after={"file_errors": batch.file_errors})
            return batch
        previous = (
            ImportBatch.objects.filter(shift_date=batch.shift_date)
            .exclude(pk=batch.pk).exclude(status=ImportStatus.REJECTED).order_by("-uploaded_at", "-id").first()
            if batch.shift_date else None
        )
        batch.previous = previous
        batch.save(update_fields=["previous"])
        rows = []
        for sheet_key, sheet in parsed.sheets.items():
            for row_no, raw in sheet.rows:
                rows.append(ImportRow(batch=batch, sheet=sheet_key, row_no=row_no, raw=raw))
        ImportRow.objects.bulk_create(rows)
        if previous is not None:
            _add_removed_rows(batch, previous)
            if previous.status == ImportStatus.PARSED:
                previous.status = ImportStatus.SUPERSEDED
                previous.save(update_fields=["status"])
        validate_batch(batch)
        log_action(actor, "import.upload", batch, after={"file_name": batch.file_name, "stats": batch.stats,
                                                         "shift_date": batch.shift_date})
    return batch


def _add_removed_rows(batch: ImportBatch, previous: ImportBatch):
    current = {(r.sheet, (r.raw.get("tab_number") or "").strip()) for r in batch.rows.all()}
    extra = []
    for r in previous.rows.exclude(diff__change="removed"):
        key = (r.sheet, (r.raw.get("tab_number") or "").strip())
        if key not in current:
            extra.append(ImportRow(batch=batch, sheet=r.sheet, row_no=100000 + r.row_no, raw=r.raw,
                                   status=RowStatus.SKIPPED, diff={"change": "removed", "previous_row": r.id,
                                                                   "previous_applied": bool(r.applied_at)}))
    ImportRow.objects.bulk_create(extra)


# ---------------------------------------------------------------------------
# Validation (whole batch: duplicates and partner checks are cross-row)
# ---------------------------------------------------------------------------
def validate_batch(batch: ImportBatch, directory: Directory | None = None):
    directory = directory or Directory()
    rows = [r for r in batch.rows.all().order_by("sheet", "row_no")]
    prev_rows = {}
    if batch.previous_id:
        for r in batch.previous.rows.exclude(diff__change="removed"):
            prev_rows[(r.sheet, (r.raw.get("tab_number") or "").strip())] = r
    active = [r for r in rows if r.diff.get("change") != "removed"]
    normalized = {}
    for r in active:
        try:
            normalized[r.id] = normalize(r.raw, directory)
        except Exception:  # never crash on unknown values
            normalized[r.id] = ({}, [item("row_crash")])

    # duplicates per sheet
    tab_rows = defaultdict(list)
    for r in active:
        tab = normalized[r.id][0].get("tab_number")
        if tab:
            tab_rows[(r.sheet, tab)].append(r.row_no)
    arrivals = {normalized[r.id][0].get("tab_number"): normalized[r.id][0] for r in active
                if r.sheet == parser.ARRIVAL and normalized[r.id][0].get("tab_number")}
    departures = {normalized[r.id][0].get("tab_number") for r in active if r.sheet == parser.DEPARTURE}

    counts = Counter()
    for r in active:
        data, errors = normalized[r.id]
        errors = list(errors)
        warnings = []
        tab = data.get("tab_number")
        emp = directory.employees.get(tab) if tab else None
        if tab and len(tab_rows[(r.sheet, tab)]) > 1:
            errors.append(item("duplicate_tab", "tab_number", tab=tab, rows=tab_rows[(r.sheet, tab)]))
        if r.sheet == parser.ARRIVAL and tab and data.get("date_from") and data.get("date_to"):
            for ptab in sorted(directory.partner_tabs.get(tab, ())):
                other = arrivals.get(ptab)
                if other and other.get("date_from") and other.get("date_to") and (
                    other["date_from"] < data["date_to"] and data["date_from"] < other["date_to"]
                ):
                    errors.append(item("partner_overlap", "tab_number", rule_code="H7", partner=ptab))
        if r.sheet == parser.ARRIVAL and tab in departures:
            warnings.append(item("in_both_sheets", "tab_number"))
        # diff with the directory (and manual overrides)
        fields_diff = dict(r.diff.get("fields") or {})
        new_fields = {}
        is_newcomer = False
        if emp is not None:
            system = _system_values(emp)
            changed, manual = [], []
            for f in DIFF_FIELDS:
                file_value = data.get(f)
                if file_value in (None, ""):
                    continue
                if str(file_value) != str(system[f]):
                    is_manual = f in (emp.manual_overrides or {})
                    choice = (fields_diff.get(f) or {}).get("choice") or ("system" if is_manual else "file")
                    new_fields[f] = {"system": system[f], "file": file_value, "manual": is_manual, "choice": choice}
                    (manual if is_manual else changed).append(f)
            if changed:
                warnings.append(item("field_mismatch", ",".join(changed), fields=changed))
            if manual:
                warnings.append(item("manual_override", ",".join(manual), fields=manual))
            if not emp.is_active:
                warnings.append(item("inactive_employee", "tab_number"))
        elif tab:
            if r.sheet == parser.ARRIVAL:
                is_newcomer = True
                warnings.append(item("newcomer", "tab_number"))
                same = directory.by_name.get((data.get("full_name") or "").lower())
                if same:
                    warnings.append(item("same_name", "full_name", tabs=sorted(same)))
            else:
                warnings.append(item("not_in_directory", "tab_number"))
        # diff with the previous upload of the same shift date
        change = "new"
        prev_changes = {}
        prev = prev_rows.get((r.sheet, tab))
        if prev is not None:
            for f in COMPARE_FIELDS:
                if (prev.raw.get(f) or "") != (r.raw.get(f) or ""):
                    prev_changes[f] = {"was": prev.raw.get(f) or "", "now": r.raw.get(f) or ""}
            change = "changed" if prev_changes else "same"
        r.diff = {"change": change, "previous": prev_changes, "fields": new_fields,
                  "previous_row": prev.id if prev else None, "previous_applied": bool(prev and prev.applied_at)}
        r.errors, r.warnings, r.is_newcomer = errors, warnings, is_newcomer
        if errors:
            r.status = RowStatus.ERROR
        elif change == "same" and prev is not None and prev.applied_at and not r.applied_at:
            r.status = RowStatus.UNCHANGED
        elif warnings:
            r.status = RowStatus.WARNING
        else:
            r.status = RowStatus.OK
        r.employee = emp
        counts[r.sheet] += 1
        counts["errors"] += 1 if errors else 0
        counts["warnings"] += 1 if (warnings and not errors) else 0
        counts["newcomers"] += 1 if (is_newcomer and not errors) else 0
        counts["changed"] += 1 if change == "changed" else 0
        counts["unchanged"] += 1 if change == "same" else 0
    ImportRow.objects.bulk_update(active, ["diff", "errors", "warnings", "is_newcomer", "status", "employee"])
    removed = sum(1 for r in rows if r.diff.get("change") == "removed")
    stats = dict(batch.stats or {})
    stats.update({
        "arrival": counts[parser.ARRIVAL], "departure": counts[parser.DEPARTURE], "errors": counts["errors"],
        "warnings": counts["warnings"], "newcomers": counts["newcomers"], "changed": counts["changed"],
        "unchanged": counts["unchanged"], "removed": removed,
    })
    batch.stats = stats
    batch.save(update_fields=["stats"])
    return batch


def update_row(row: ImportRow, raw: dict | None, diff_choices: dict | None, actor) -> ImportRow:
    batch = row.batch
    if batch.status in (ImportStatus.REJECTED, ImportStatus.SUPERSEDED):
        raise ServiceError(_("Партия не может быть изменена"), code="batch_closed")
    if row.applied_at:
        raise ServiceError(_("Строка уже применена"), code="row_applied")
    if row.diff.get("change") == "removed":
        raise ServiceError(_("Строка удалена из файла"), code="row_removed")
    with transaction.atomic():
        before = {"raw": row.raw, "diff": row.diff}
        if raw:
            merged = dict(row.raw)
            for k, v in raw.items():
                if k in parser.COLUMNS:
                    merged[k] = "" if v is None else str(v).strip()
            row.raw = merged
        if diff_choices:
            fields = dict(row.diff.get("fields") or {})
            for f, choice in diff_choices.items():
                if choice not in ("system", "file"):
                    raise ServiceError(_("Выбор должен быть system или file"), code="invalid_choice")
                fields.setdefault(f, {})["choice"] = choice
            row.diff = {**row.diff, "fields": fields}
        row.save(update_fields=["raw", "diff"])
        validate_batch(batch)
        row.refresh_from_db()
        log_action(actor, "import.row_update", row, before=before, after={"raw": row.raw, "diff": row.diff})
    return row


# ---------------------------------------------------------------------------
# Apply
# ---------------------------------------------------------------------------
def _infer_category(position: str) -> str:
    if position:
        cats = Counter(Employee.objects.filter(position__iexact=position).values_list("category", flat=True))
        if cats:
            return cats.most_common(1)[0][0]
        low = position.lower()
        if any(w in low for w in ITR_POSITION_WORDS):
            return Category.ITR
    return Category.WORKER


def _department(name: str):
    if not name:
        return None
    dep, _created = Department.objects.get_or_create(name=name)
    return dep


def _upsert_employee(row: ImportRow, data: dict, actor, directory: Directory) -> tuple[Employee, bool]:
    emp = directory.employees.get(data["tab_number"])
    if emp is None:
        emp = Employee.objects.create(
            tab_number=data["tab_number"], full_name=data["full_name"], sex=data["sex"],
            department=_department(data["department"]), position=data["position"],
            category=_infer_category(data["position"]), camp_id=data["camp_id"], shift=data["shift"], is_newcomer=True,
        )
        log_action(actor, "employee.create", emp, after=snapshot(emp), reason=f"import:{row.batch_id}", camp=emp.camp_id)
        directory.employees[emp.tab_number] = emp
        return emp, True
    fields = row.diff.get("fields") or {}
    updates = {f: d for f, d in fields.items() if d.get("choice") == "file"}
    if updates:
        before = snapshot(emp)
        for f in updates:
            if f == "department":
                emp.department = _department(data["department"])
            elif f == "camp":
                emp.camp_id = data["camp_id"]
            else:
                setattr(emp, f, data[f])
        emp.save()
        log_action(actor, "employee.update", emp, before=before, after=snapshot(emp), reason=f"import:{row.batch_id}",
                   camp=emp.camp_id)
    return emp, False


def _close_departure(emp: Employee, dep_date, actor, batch, stays_by_emp) -> str:
    """Close the stay that covers the departure date. Returns released|already|not_living."""
    stays = [s for s in stays_by_emp.get(emp.id, ()) if s.date_from < dep_date <= s.date_to]
    if not stays:
        return "not_living"
    result = "already"
    for stay in stays:
        if stay.date_to == dep_date:
            continue
        before = snapshot(stay)
        stay.date_to = dep_date
        stay.save(update_fields=["date_to", "updated_at"])
        log_action(actor, "stay.departure", stay, before=before, after=snapshot(stay), reason=f"import:{batch.id}",
                   camp=housing.camp_of_bed(stay.bed))
        result = "released"
    return result


def _previous_stays(emp: Employee, batch: ImportBatch):
    """Stays created by earlier uploads of the same shift list."""
    return Stay.objects.filter(employee=emp, import_batch__shift_date=batch.shift_date).exclude(
        import_batch=batch).exclude(status=StayStatus.CANCELLED).select_related("bed__room__floor__building")


def _withdraw_previous(emp: Employee, batch: ImportBatch, actor, new_dates=None):
    """A row changed or disappeared in a repeated upload: proposals are withdrawn,
    confirmed stays with the same arrival date get the new departure date."""
    for stay in _previous_stays(emp, batch):
        if stay.status == StayStatus.PROPOSED:
            before = snapshot(stay)
            stay.status = StayStatus.CANCELLED
            stay.save(update_fields=["status", "updated_at"])
            log_action(actor, "stay.cancel", stay, before=before, after=snapshot(stay), reason=f"import:{batch.id}:changed",
                       camp=housing.camp_of_bed(stay.bed))
            continue
        if new_dates is None:
            continue  # confirmed stays are never dropped silently: the commandant decides
        d_from, d_to = new_dates
        if stay.date_from != d_from or stay.date_to == d_to:
            continue
        try:
            if d_to < stay.date_to:
                housing.checkout(stay, d_to, actor, reason=f"import:{batch.id}:changed")
            else:
                housing.extend(stay, d_to, actor, reason=f"import:{batch.id}:changed")
        except (RuleViolation, ServiceError):
            pass  # allocation pre-check will raise a conflict decision


def _queue_proposals_notice(batch: ImportBatch, stays) -> None:
    """After an import: per camp, how many proposed beds wait for the commandant's confirmation."""
    from apps.accounts.models import Role
    from apps.housing.models import StayStatus
    from apps.notifications.models import NotificationKind
    from apps.notifications.services import notify_role

    per_camp = Counter(s.bed.room.floor.building.camp_id for s in stays if s.status == StayStatus.PROPOSED)
    if not per_camp:
        return

    def send():
        for camp_id, count in per_camp.items():
            notify_role(Role.COMMANDANT, NotificationKind.PROPOSALS_NEW, {
                "title_key": "notifications:kinds.proposals_new",
                "params": {"count": count, "file": batch.file_name},
                "batch": batch.pk, "link": "/decisions?tab=proposals",
            }, camp_id=camp_id)

    transaction.on_commit(send)


def apply_batch(batch: ImportBatch, actor, camp_ids=None) -> dict:
    """Apply rows (of camps in `camp_ids`, None = all). Returns {stats, proposals, decisions}."""
    if batch.status == ImportStatus.REJECTED:
        raise ServiceError(_("Файл отклонён, применять нечего"), code="batch_rejected")
    if batch.status == ImportStatus.SUPERSEDED:
        raise ServiceError(_("Есть более новая загрузка этого списка"), code="batch_superseded")
    if batch.status == ImportStatus.APPLIED:
        raise ServiceError(_("Список уже применён"), code="batch_applied")
    directory = Directory()
    stats = Counter()
    with transaction.atomic():
        batch = ImportBatch.objects.select_for_update().get(pk=batch.pk)
        rows = list(batch.rows.filter(applied_at__isnull=True).order_by("sheet", "row_no"))
        now = timezone.now()
        in_scope = []
        for r in rows:
            camp = directory.camp(r.raw.get("camp") or "")
            if camp_ids is not None and (camp is None or camp.id not in camp_ids):
                continue
            in_scope.append(r)

        # removed rows: proposals made by the previous upload are withdrawn
        for r in in_scope:
            if r.diff.get("change") == "removed" and r.sheet == parser.ARRIVAL and batch.previous_id:
                emp = directory.employees.get((r.raw.get("tab_number") or "").strip())
                if emp is not None:
                    _withdraw_previous(emp, batch, actor)
                stats["removed"] += 1

        valid = [r for r in in_scope if r.status in (RowStatus.OK, RowStatus.WARNING)]
        departures, arrivals = [], []
        for r in valid:
            data, errors = normalize(r.raw, directory)
            if errors:
                continue
            (arrivals if r.sheet == parser.ARRIVAL else departures).append((r, data))

        # 1. directory: newcomers and accepted field changes (arrival rows)
        arrival_items = []
        for r, data in arrivals:
            emp, created = _upsert_employee(r, data, actor, directory)
            if not emp.is_active:
                continue
            stats["newcomers_created"] += 1 if created else 0
            r.employee = emp
            if r.diff.get("change") == "changed" and batch.previous_id:
                _withdraw_previous(emp, batch, actor, new_dates=(data["date_from"], data["date_to"]))
            arrival_items.append((emp, data["date_from"], data["date_to"]))

        # 2. departures close stays (date_to = departure date)
        dep_emps = {data["tab_number"]: directory.employees.get(data["tab_number"]) for _, data in departures}
        stays_by_emp = defaultdict(list)
        for st in housing.stay_queryset().filter(employee_id__in=[e.id for e in dep_emps.values() if e]).exclude(
            status=StayStatus.CANCELLED
        ):
            stays_by_emp[st.employee_id].append(st)
        for r, data in departures:
            emp = dep_emps.get(data["tab_number"])
            if emp is None:
                continue
            r.employee = emp
            res = _close_departure(emp, data["date_to"], actor, batch, stays_by_emp)
            if res == "not_living":
                r.warnings = list(r.warnings) + [item("not_living", "tab_number")]
                r.status = RowStatus.WARNING
                stats["not_living"] += 1
            else:
                stats["released"] += 1

        # 3. arrivals through the engine
        outcome = housing.allocate_employees(arrival_items, actor, import_batch=batch)
        stats["allocated"] = len(outcome.stays)
        stats["own_bed"] = outcome.own_bed
        stats["pending"] = len(outcome.decisions)
        stats["already_housed"] = outcome.skipped

        for r in in_scope:
            r.applied_at = now
        ImportRow.objects.bulk_update(in_scope, ["applied_at", "warnings", "status", "employee"])

        remaining = batch.rows.filter(applied_at__isnull=True).exclude(
            status__in=[RowStatus.ERROR, RowStatus.UNCHANGED]).exclude(diff__change="removed").exists()
        apply_stats = {k: stats.get(k, 0) for k in ("released", "allocated", "own_bed", "pending", "newcomers_created",
                                                    "already_housed", "not_living", "removed")}
        bstats = dict(batch.stats or {})
        prev_apply = bstats.get("applied") or {}
        bstats["applied"] = {k: prev_apply.get(k, 0) + v for k, v in apply_stats.items()}
        bstats["allocated"] = bstats["applied"]["allocated"]
        bstats["pending"] = bstats["applied"]["pending"]
        batch.stats = bstats
        if not remaining:
            batch.status = ImportStatus.APPLIED
            batch.applied_at = now
            if batch.previous_id:
                ImportBatch.objects.filter(pk=batch.previous_id).exclude(status=ImportStatus.REJECTED).update(
                    status=ImportStatus.SUPERSEDED)
        batch.save(update_fields=["stats", "status", "applied_at"])
        log_action(actor, "import.apply", batch, after={"stats": apply_stats, "status": batch.status,
                                                        "camps": list(camp_ids) if camp_ids is not None else None})
        _queue_proposals_notice(batch, outcome.stays)
    return {"stats": apply_stats, "proposals": outcome.stays, "decisions": outcome.decisions}


def batch_rows(batch: ImportBatch):
    return batch.rows.all().order_by("sheet", "row_no")


def rows_filter(qs, status=None, sheet=None):
    if status:
        qs = qs.filter(status__in=status.split(","))
    if sheet:
        qs = qs.filter(sheet=sheet)
    return qs

