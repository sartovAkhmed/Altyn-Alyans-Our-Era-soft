"""Housing services: database layer around the pure allocation engine (RULES 1.2-1.5, 1.7).

Every data-changing function writes an AuditLog. Rule violations raise RuleViolation with a rule code.
Bed/room invariants are checked inside transaction.atomic() with the affected rooms locked
(select_for_update); H7 is also guaranteed by the database EXCLUDE constraint.
"""

from __future__ import annotations

import secrets
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta

from django.contrib.auth.hashers import make_password
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.translation import gettext as _

from apps.audit.services import log_action, snapshot
from apps.camps.models import Bed, BedStatus, Building, BuildingDepartment, Camp, Floor, Room, RoomStatus
from apps.core.exceptions import RuleViolation, ServiceError
from apps.staff.models import Employee

from . import engine as eng
from .messages import as_reason, fmt_range, render
from .models import (
    DecisionKind,
    GuestBooking,
    GuestBookingStatus,
    PendingDecision,
    RuleConfig,
    Stay,
    StaySource,
    StayStatus,
)

ACTIVE = ~Q(status=StayStatus.CANCELLED)
CAMP_PATH = "bed__room__floor__building__camp"


# ---------------------------------------------------------------------------
# Conversion model -> engine input
# ---------------------------------------------------------------------------
def bed_queryset():
    return Bed.objects.select_related("room__floor__building", "partner_a", "partner_b")


def stay_queryset():
    return Stay.objects.select_related(
        "bed__room__floor__building", "employee__department", "guest_booking", "confirmed_by"
    )


def to_bed_in(bed: Bed) -> eng.BedIn:
    room = bed.room
    floor = room.floor
    building = floor.building
    partners = [p for p in (bed.partner_a, bed.partner_b) if p is not None]
    return eng.BedIn(
        id=bed.id, code=bed.code, room_id=room.id, room_code=room.code, room_capacity=room.capacity,
        room_active=room.status == RoomStatus.ACTIVE, bed_active=bed.status == BedStatus.ACTIVE, floor_id=floor.id, floor_is_female=floor.is_female,
        building_id=building.id, building_code=building.code, camp_id=building.camp_id,
        partner_ids=tuple(p.id for p in partners), partner_shifts=tuple(p.shift for p in partners if p.is_active),
    )


def person_key(employee=None, guest=None) -> str:
    return f"employee:{employee.id}" if employee is not None else f"guest:{guest.id}"


def stay_person_key(stay: Stay) -> str:
    return f"employee:{stay.employee_id}" if stay.employee_id else f"guest:{stay.guest_booking_id}"


def to_stay_in(stay: Stay) -> eng.StayIn:
    emp = stay.employee if stay.employee_id else None
    return eng.StayIn(
        id=stay.id, bed_id=stay.bed_id, person_key=stay_person_key(stay), date_from=stay.date_from, date_to=stay.date_to,
        shift=emp.shift if emp else None, department_id=emp.department_id if emp else None,
        rotation_letter=emp.rotation_letter if emp else "", kind="employee" if emp else "guest", status=stay.status,
    )


def own_beds_map() -> dict[int, tuple[int, ...]]:
    result: dict[int, list[int]] = defaultdict(list)
    for bed_id, a, b in Bed.objects.filter(Q(partner_a__isnull=False) | Q(partner_b__isnull=False)).values_list(
        "id", "partner_a_id", "partner_b_id"
    ):
        for emp_id in {a, b}:
            if emp_id:
                result[emp_id].append(bed_id)
    return {k: tuple(v) for k, v in result.items()}


def employee_person(emp: Employee, own_map=None) -> eng.PersonIn:
    if own_map is None:
        own = tuple(Bed.objects.filter(Q(partner_a=emp) | Q(partner_b=emp)).values_list("id", flat=True))
    else:
        own = own_map.get(emp.id, ())
    return eng.PersonIn(
        key=person_key(employee=emp), kind="employee", id=emp.id, sex=emp.sex, camp_id=emp.camp_id,
        tab_number=emp.tab_number, shift=emp.shift, category=emp.category, department_id=emp.department_id,
        rotation_letter=emp.rotation_letter, own_bed_ids=own, is_newcomer=emp.is_newcomer, name=emp.full_name,
    )


def guest_person(g: GuestBooking, camp_id=None) -> eng.PersonIn:
    return eng.PersonIn(
        key=person_key(guest=g), kind="guest", id=g.id, sex=g.sex, camp_id=camp_id if camp_id is not None else g.camp_id,
        tab_number=g.external_id, organization=g.organization, name=g.full_name,
    )


def rule_configs() -> list[eng.RuleCfg]:
    return [eng.RuleCfg(code=r.code, enabled=r.enabled, is_hard=r.is_hard, weight=r.weight, params=r.params or {})
            for r in RuleConfig.objects.all()]


def building_rules() -> list[eng.BuildingRuleIn]:
    return [
        eng.BuildingRuleIn(building_id=r.building_id, department_id=r.department_id, category=r.category or "",
                           shift=r.shift or "", sex=r.sex or "", is_guest=r.is_guest)
        for r in BuildingDepartment.objects.all()
    ]


def load_context(camp_ids, date_from: date, date_to: date, person_filters=()) -> tuple[eng.Context, dict[int, Bed]]:
    """Beds of the camps (None = all) and active stays overlapping [date_from, date_to)."""
    beds = bed_queryset()
    if camp_ids is not None:
        beds = beds.filter(room__floor__building__camp_id__in=list(camp_ids))
    beds = list(beds)
    stays = stay_queryset().filter(ACTIVE, date_from__lt=date_to, date_to__gt=date_from)
    if camp_ids is not None:
        cond = Q(**{f"{CAMP_PATH}__in": list(camp_ids)})
        for f in person_filters:
            cond |= f
        stays = stays.filter(cond)
    ctx = eng.Context(
        beds=[to_bed_in(b) for b in beds], stays=[to_stay_in(s) for s in stays],
        rules=rule_configs(), building_rules=building_rules(),
    )
    return ctx, {b.id: b for b in beds}


def lock_rooms(camp_ids=None, room_ids=None):
    qs = Room.objects.select_for_update().order_by("id")
    if room_ids is not None:
        qs = qs.filter(id__in=list(room_ids))
    elif camp_ids is not None:
        qs = qs.filter(floor__building__camp_id__in=list(camp_ids))
    return list(qs.values_list("id", flat=True))


def camp_of_bed(bed: Bed) -> int:
    return bed.room.floor.building.camp_id


def today() -> date:
    return timezone.localdate()


# ---------------------------------------------------------------------------
# Person resolution
# ---------------------------------------------------------------------------
@dataclass
class PersonRef:
    person: eng.PersonIn
    employee: Employee | None = None
    guest: GuestBooking | None = None

    @property
    def camp_id(self):
        return self.employee.camp_id if self.employee else (self.guest.camp_id if self.guest else None)

    def stay_kwargs(self):
        return {"employee": self.employee} if self.employee else {"guest_booking": self.guest}

    def person_filter(self) -> Q:
        return Q(employee=self.employee) if self.employee else Q(guest_booking=self.guest)


def resolve_person(person_type: str, person_id: int, camp_id=None) -> PersonRef:
    if person_type == "employee":
        emp = Employee.objects.filter(pk=person_id).select_related("department").first()
        if emp is None:
            raise ServiceError(_("Сотрудник не найден"), code="not_found", status_code=404)
        if not emp.is_active:
            raise ServiceError(_("Сотрудник деактивирован"), code="inactive")
        return PersonRef(person=employee_person(emp), employee=emp)
    g = GuestBooking.objects.filter(pk=person_id).first()
    if g is None:
        raise ServiceError(_("Бронь не найдена"), code="not_found", status_code=404)
    return PersonRef(person=guest_person(g, camp_id), guest=g)


def _ref_for_stay(stay: Stay, camp_id=None) -> PersonRef:
    if stay.employee_id:
        return PersonRef(person=employee_person(stay.employee), employee=stay.employee)
    return PersonRef(person=guest_person(stay.guest_booking, camp_id), guest=stay.guest_booking)


# ---------------------------------------------------------------------------
# Checks
# ---------------------------------------------------------------------------
def _check_in_context(ref: PersonRef, bed: Bed, date_from, date_to, ignore=(), check_h3=True) -> eng.CheckResult:
    camp_id = camp_of_bed(bed)
    camps = {camp_id}
    if ref.person.camp_id:
        camps.add(ref.person.camp_id)
    ctx, _beds = load_context(camps, date_from, date_to, person_filters=[ref.person_filter()])
    bed_in = ctx.beds[bed.id]
    return eng.check_bed(ref.person, bed_in, date_from, date_to, ctx, ignore_stay_ids=ignore, check_h3=check_h3)


def check(ref: PersonRef, bed: Bed, date_from, date_to, stay_id=None) -> dict:
    """Dry run for drag & drop highlighting (POST stays/check)."""
    res = _check_in_context(ref, bed, date_from, date_to, ignore=[stay_id] if stay_id else ())
    return {
        "ok": res.ok,
        "violations": [{"rule_code": m.rule_code, "code": m.code, "text": m.text, "params": eng._jsonable(m.params)}
                       for m in res.violations],
        "warnings": [{"rule_code": m.rule_code, "code": m.code, "text": m.text, "points": m.points} for m in res.warnings],
        "score": res.score,
        "rules_applied": res.rules_applied,
    }


def _raise_violation(res: eng.CheckResult):
    first = res.violations[0]
    raise RuleViolation(first.rule_code, first.text, {
        "code": first.code, **eng._jsonable(first.params),
        "violations": [m.as_dict() for m in res.violations],
    })


def _require_reason_for_warnings(res: eng.CheckResult, reason: str):
    if res.warnings and not (reason or "").strip():
        raise ServiceError(
            _("Нарушены мягкие правила: укажите причину"), code="reason_required",
            params={"warnings": [m.as_dict() for m in res.warnings]},
        )


def candidates(ref: PersonRef, date_from, date_to, floor_id=None, camp_id=None, bed_id=None, only_ok=False) -> list[dict]:
    camp = camp_id or ref.person.camp_id
    camps = {camp} if camp else None
    ctx, beds = load_context(camps, date_from, date_to, person_filters=[ref.person_filter()])
    pool = ctx.sorted_beds()
    if floor_id:
        pool = [b for b in pool if b.floor_id == int(floor_id)]
    if bed_id:
        pool = [b for b in pool if b.id == int(bed_id)]
    person = ref.person
    if person.kind == "guest" and camp:
        person = guest_person(ref.guest, camp)
    out = []
    for b in pool:
        res = eng.check_bed(person, b, date_from, date_to, ctx)
        if only_ok and not res.ok:
            continue
        d = res.as_dict()
        d.update({"room_code": b.room_code, "building_code": b.building_code, "floor_id": b.floor_id})
        out.append(d)
    out.sort(key=lambda d: (not d["ok"], -d["score"], d["bed_code"]))
    return out


# ---------------------------------------------------------------------------
# Notifications and decisions
# ---------------------------------------------------------------------------
def _notify_person(stay: Stay, kind: str):
    from apps.accounts.models import User
    from apps.notifications.services import notify

    qs = User.objects.filter(employee_id=stay.employee_id) if stay.employee_id else User.objects.filter(
        guest_booking_id=stay.guest_booking_id)
    users = list(qs.filter(is_active=True))
    if not users:
        return
    notify(users, kind, {
        "title_key": f"notifications:kinds.{kind}",
        "params": {"bed": stay.bed.code, "date_from": stay.date_from.isoformat(), "date_to": stay.date_to.isoformat()},
        "stay_id": stay.id,
    })


def _queue_decision_notice(d: PendingDecision):
    """New cases are announced once per transaction and camp: an import with 40 cases gives one notification."""
    conn = transaction.get_connection()
    if not conn.in_atomic_block:
        _send_decision_notices({d.camp_id: [d]})
        return
    if not any(entry[1] is _flush_decision_notices for entry in conn.run_on_commit):
        conn.aa_decision_queue = defaultdict(list)  # new transaction (or the previous one rolled back)
        transaction.on_commit(_flush_decision_notices)
    conn.aa_decision_queue[d.camp_id].append(d)


def _flush_decision_notices():
    conn = transaction.get_connection()
    queue, conn.aa_decision_queue = getattr(conn, "aa_decision_queue", None) or {}, None
    _send_decision_notices(queue)


def _send_decision_notices(queue: dict):
    from apps.accounts.models import Role
    from apps.notifications.models import NotificationKind
    from apps.notifications.services import notify_role

    for camp_id, items in queue.items():
        first = items[0]
        person = first.employee or first.guest_booking
        one = len(items) == 1
        notify_role(Role.COMMANDANT, NotificationKind.DECISION_NEW, {
            "title_key": "notifications:kinds.decision_new" if one else "notifications:kinds.decisions_new",
            "params": {"count": len(items), "name": getattr(person, "full_name", ""), "decision_kind": first.kind},
            "decision": first.pk if one else None,
            "link": f"/decisions?decision={first.pk}" if one else "/decisions",
        }, camp_id=camp_id)


def upsert_decision(*, kind, camp_id, date_from, date_to, rule_code, reason: dict, employee=None, guest=None,
                    import_batch=None, actor=None) -> PendingDecision:
    qs = PendingDecision.objects.filter(resolved_at__isnull=True, date_from=date_from)
    qs = qs.filter(employee=employee) if employee is not None else qs.filter(guest_booking=guest)
    d = qs.first()
    if d is None:
        d = PendingDecision.objects.create(
            kind=kind, employee=employee, guest_booking=guest, camp_id=camp_id, date_from=date_from, date_to=date_to,
            rule_code=rule_code, reason=reason, import_batch=import_batch,
        )
        log_action(actor, "decision.create", d, after=snapshot(d), reason=reason.get("text", ""), camp=camp_id)
        _queue_decision_notice(d)
    else:
        before = snapshot(d)
        d.kind, d.camp_id, d.date_to, d.rule_code, d.reason = kind, camp_id, date_to, rule_code, reason
        if import_batch is not None:
            d.import_batch = import_batch
        d.save()
        log_action(actor, "decision.update", d, before=before, after=snapshot(d), reason=reason.get("text", ""),
                   camp=camp_id)
    return d


def resolve_decisions_for(ref_or_kwargs, date_from, date_to, actor, resolution: str):
    if isinstance(ref_or_kwargs, PersonRef):
        filt = ref_or_kwargs.person_filter()
    else:
        filt = Q(**ref_or_kwargs)
    qs = PendingDecision.objects.filter(filt, resolved_at__isnull=True).filter(
        Q(date_from__isnull=True) | Q(date_from__lt=date_to), Q(date_to__isnull=True) | Q(date_to__gt=date_from)
    )
    now = timezone.now()
    for d in qs:
        d.resolved_at, d.resolved_by, d.resolution = now, actor if getattr(actor, "pk", None) else None, resolution
        d.save(update_fields=["resolved_at", "resolved_by", "resolution"])
        log_action(actor, "decision.resolve", d, after={"resolution": resolution}, camp=d.camp_id)


def resolve_decision(decision: PendingDecision, resolution: str, actor) -> PendingDecision:
    if decision.resolved_at:
        return decision
    decision.resolved_at = timezone.now()
    decision.resolved_by = actor if getattr(actor, "pk", None) else None
    decision.resolution = resolution or "resolved"
    decision.save(update_fields=["resolved_at", "resolved_by", "resolution"])
    log_action(actor, "decision.resolve", decision, after={"resolution": decision.resolution}, reason=resolution,
               camp=decision.camp_id)
    return decision


# ---------------------------------------------------------------------------
# Allocation run (import apply)
# ---------------------------------------------------------------------------
@dataclass
class AllocationOutcome:
    stays: list[Stay] = field(default_factory=list)
    decisions: list[PendingDecision] = field(default_factory=list)
    own_bed: int = 0
    skipped: int = 0


def allocate_employees(items, actor, import_batch=None, camp_ids=None) -> AllocationOutcome:
    """items: [(employee, date_from, date_to)]. Persists proposed stays and pending decisions.

    Must be called inside transaction.atomic(); rooms of the involved camps are locked.
    """
    outcome = AllocationOutcome()
    if not items:
        return outcome
    camps = set(camp_ids) if camp_ids else {e.camp_id for e, _, _ in items}
    lock_rooms(camp_ids=camps)
    d_from = min(df for _, df, _ in items)
    d_to = max(dt for _, _, dt in items)
    emp_ids = [e.id for e, _, _ in items]
    ctx, beds = load_context(camps, d_from, d_to, person_filters=[Q(employee_id__in=emp_ids)])
    own_map = own_beds_map()

    requests = []
    by_key = {}
    for emp, df, dt in items:
        person = employee_person(emp, own_map)
        by_key[person.key] = emp
        existing = [s for s in ctx.stays_by_person.get(person.key, ()) if eng.overlaps(s.date_from, s.date_to, df, dt)]
        if existing:
            if any(s.date_from <= df and s.date_to >= dt for s in existing):
                outcome.skipped += 1  # already housed for these dates (idempotent re-apply)
                continue
            reason = as_reason("already_housed_conflict", {"dates": fmt_range(existing[0].date_from, existing[0].date_to)})
            outcome.decisions.append(upsert_decision(
                kind=DecisionKind.CONFLICT, camp_id=emp.camp_id, date_from=df, date_to=dt, rule_code="H7", reason=reason,
                employee=emp, import_batch=import_batch, actor=actor,
            ))
            continue
        requests.append(eng.Request(person=person, date_from=df, date_to=dt))

    result = eng.allocate(requests, ctx)
    new_stays = []
    for prop in result.proposals:
        emp = by_key[prop.person.key]
        reason = as_reason(prop.reason_code, prop.reason_params, contested=prop.contested,
                           warnings=[w.as_dict() for w in prop.warnings])
        new_stays.append((prop, Stay(
            bed=beds[prop.bed.id], employee=emp, date_from=prop.date_from, date_to=prop.date_to,
            status=StayStatus.PROPOSED, source=StaySource.AUTO, score=prop.score, reason=reason,
            rules_applied=prop.rules_applied, import_batch=import_batch,
        )))
    created = []
    try:
        with transaction.atomic():
            Stay.objects.bulk_create([st for _, st in new_stays])
        created = new_stays
    except IntegrityError:
        # Fallback (should not happen: rooms are locked): insert one by one, conflicts -> pending (H7).
        for prop, st in new_stays:
            try:
                with transaction.atomic():
                    st.pk = None
                    st.save()
                created.append((prop, st))
            except IntegrityError:
                emp = by_key[prop.person.key]
                outcome.decisions.append(upsert_decision(
                    kind=DecisionKind.CONFLICT, camp_id=emp.camp_id, date_from=prop.date_from, date_to=prop.date_to,
                    rule_code="H7", reason=as_reason("H7", {"bed": prop.bed.code, "date_from": prop.date_from,
                                                           "date_to": prop.date_to}),
                    employee=emp, import_batch=import_batch, actor=actor,
                ))
    open_decisions = defaultdict(list)
    for d in PendingDecision.objects.filter(resolved_at__isnull=True, employee_id__in=emp_ids):
        open_decisions[d.employee_id].append(d)
    now = timezone.now()
    for prop, stay in created:
        if prop.is_own_bed:
            outcome.own_bed += 1
        outcome.stays.append(stay)
        log_action(actor, "stay.propose", stay, after=snapshot(stay), reason=stay.reason["text"], camp=prop.bed.camp_id)
        for d in open_decisions.get(stay.employee_id, ()):
            if (d.date_from is None or d.date_from < stay.date_to) and (d.date_to is None or d.date_to > stay.date_from):
                d.resolved_at, d.resolved_by, d.resolution = now, actor if getattr(actor, "pk", None) else None, "allocated"
                d.save(update_fields=["resolved_at", "resolved_by", "resolution"])
                log_action(actor, "decision.resolve", d, after={"resolution": "allocated"}, camp=d.camp_id)
    for und in result.undecided:
        emp = by_key[und.person.key]
        params = dict(und.reason_params)
        if und.cut_counts:
            params["cut_counts"] = und.cut_counts
        kind = {"own_bed_busy": DecisionKind.OWN_BED_BUSY, "newcomer": DecisionKind.NEWCOMER}.get(und.kind,
                                                                                                  DecisionKind.NO_BED)
        outcome.decisions.append(upsert_decision(
            kind=kind, camp_id=emp.camp_id, date_from=und.date_from, date_to=und.date_to, rule_code=und.rule_code,
            reason=as_reason(und.reason_code, params), employee=emp, import_batch=import_batch, actor=actor,
        ))
    return outcome


# ---------------------------------------------------------------------------
# Stay actions (RULES 1.7)
# ---------------------------------------------------------------------------
def _save_stay(stay: Stay, bed_code: str = ""):
    try:
        with transaction.atomic():
            stay.save()
    except IntegrityError as exc:
        if "stay_bed_no_overlap_h7" in str(exc) or "exclusion" in str(exc).lower():
            raise RuleViolation("H7", render("H7", {"bed": bed_code or stay.bed.code, "date_from": stay.date_from,
                                                     "date_to": stay.date_to}), {"bed": bed_code})
        raise


def confirm_stay(stay: Stay, actor) -> Stay:
    if stay.status == StayStatus.CANCELLED:
        raise ServiceError(_("Проживание отменено"), code="cancelled")
    if stay.status == StayStatus.CONFIRMED:
        return stay
    with transaction.atomic():
        stay = Stay.objects.select_for_update().get(pk=stay.pk)
        before = snapshot(stay)
        stay.status = StayStatus.CONFIRMED
        stay.confirmed_by = actor if getattr(actor, "pk", None) else None
        stay.confirmed_at = timezone.now()
        stay.save(update_fields=["status", "confirmed_by", "confirmed_at", "updated_at"])
        log_action(actor, "stay.confirm", stay, before=before, after=snapshot(stay), camp=camp_of_bed(stay.bed))
        if stay.guest_booking_id:
            _mark_guest_assigned(stay.guest_booking, camp_of_bed(stay.bed), actor)
    _notify_person(stay, "bed_assigned")
    return stay


def confirm_bulk(qs, actor, ids=None, import_batch=None, camp=None) -> int:
    """Without ids: confirm all non-contested proposals in qs (already camp-scoped by the caller)."""
    qs = qs.filter(status=StayStatus.PROPOSED)
    if ids:
        qs = qs.filter(id__in=ids)
    else:
        qs = qs.exclude(reason__contested=True)
    if import_batch:
        qs = qs.filter(import_batch_id=import_batch)
    if camp:
        qs = qs.filter(**{f"{CAMP_PATH}_id": camp})
    n = 0
    for stay in qs.select_related("bed__room__floor__building", "employee", "guest_booking"):
        confirm_stay(stay, actor)
        n += 1
    return n


def assign(ref: PersonRef, bed: Bed, date_from, date_to, actor, reason: str = "", source=StaySource.MANUAL) -> Stay:
    """Manual assignment from 'Требует решения' (all hard rules; soft warnings need a reason)."""
    with transaction.atomic():
        lock_rooms(room_ids=[bed.room_id])
        if ref.guest is not None and ref.person.camp_id is None:
            ref = PersonRef(person=guest_person(ref.guest, camp_of_bed(bed)), guest=ref.guest)
        res = _check_in_context(ref, bed, date_from, date_to)
        if not res.ok:
            _raise_violation(res)
        _require_reason_for_warnings(res, reason)
        code = "guest_assign" if ref.guest is not None else "manual"
        stay = Stay(
            bed=bed, date_from=date_from, date_to=date_to, status=StayStatus.CONFIRMED, source=source, score=res.score,
            reason=as_reason(code, {}, comment=reason, warnings=[w.as_dict() for w in res.warnings]),
            rules_applied=res.rules_applied, confirmed_by=actor if getattr(actor, "pk", None) else None,
            confirmed_at=timezone.now(), **ref.stay_kwargs(),
        )
        _save_stay(stay, bed.code)
        log_action(actor, "stay.assign", stay, after=snapshot(stay), reason=reason, camp=camp_of_bed(bed))
        resolve_decisions_for(ref, date_from, date_to, actor, "assigned")
        if ref.guest is not None:
            _mark_guest_assigned(ref.guest, camp_of_bed(bed), actor)
    _notify_person(stay, "bed_assigned")
    return stay


def move(stay: Stay, bed: Bed, actor, date_from=None, reason: str = "") -> Stay:
    """Move a stay to another bed (optionally from a date: the stay is split). Re-checks all hard rules."""
    if stay.status == StayStatus.CANCELLED:
        raise ServiceError(_("Проживание отменено"), code="cancelled")
    split = date_from is not None and stay.date_from < date_from < stay.date_to
    if date_from is not None and not split and date_from != stay.date_from:
        raise ServiceError(_("Дата переселения вне периода проживания"), code="invalid_date")
    new_from = date_from if split else stay.date_from
    with transaction.atomic():
        lock_rooms(room_ids=sorted({bed.room_id, stay.bed.room_id}))
        stay = Stay.objects.select_for_update(of=("self",)).select_related("bed__room__floor__building", "employee",
                                                               "guest_booking").get(pk=stay.pk)
        ref = _ref_for_stay(stay, camp_id=camp_of_bed(bed) if stay.guest_booking_id else None)
        res = _check_in_context(ref, bed, new_from, stay.date_to, ignore=[stay.id])
        if not res.ok:
            _raise_violation(res)
        _require_reason_for_warnings(res, reason)
        before = snapshot(stay)
        old_bed = stay.bed
        reason_json = as_reason("moved", {"from_bed": old_bed.code}, comment=reason,
                                warnings=[w.as_dict() for w in res.warnings])
        now = timezone.now()
        if split:
            old_to = stay.date_to
            stay.date_to = new_from
            _save_stay(stay)
            new = Stay(
                bed=bed, date_from=new_from, date_to=old_to, status=StayStatus.CONFIRMED, source=StaySource.MANUAL,
                score=res.score, reason=reason_json, rules_applied=res.rules_applied, import_batch=stay.import_batch,
                confirmed_by=actor if getattr(actor, "pk", None) else None, confirmed_at=now,
                employee=stay.employee, guest_booking=stay.guest_booking,
            )
            _save_stay(new, bed.code)
            log_action(actor, "stay.move", new, before=before, after=snapshot(new), reason=reason, camp=camp_of_bed(bed))
            result = new
        else:
            stay.bed = bed
            stay.status = StayStatus.CONFIRMED
            stay.source = StaySource.MANUAL
            stay.score = res.score
            stay.reason = reason_json
            stay.rules_applied = res.rules_applied
            stay.confirmed_by = actor if getattr(actor, "pk", None) else None
            stay.confirmed_at = now
            _save_stay(stay, bed.code)
            log_action(actor, "stay.move", stay, before=before, after=snapshot(stay), reason=reason,
                       camp=camp_of_bed(bed))
            result = stay
    _notify_person(result, "moved")
    return result


def checkout(stay: Stay, on_date: date, actor, reason: str = "") -> Stay:
    """Early departure: the stay closes on `on_date` (half-open, the bed is free from that day)."""
    if stay.status == StayStatus.CANCELLED:
        raise ServiceError(_("Проживание отменено"), code="cancelled")
    if on_date >= stay.date_to:
        raise ServiceError(_("Дата выезда должна быть раньше текущей"), code="invalid_date")
    with transaction.atomic():
        before = snapshot(stay)
        if on_date <= stay.date_from:
            stay.status = StayStatus.CANCELLED
        else:
            stay.date_to = on_date
        stay.save()
        log_action(actor, "stay.checkout", stay, before=before, after=snapshot(stay), reason=reason,
                   camp=camp_of_bed(stay.bed))
        sync_sport_bookings(stay.employee or stay.guest_booking, actor, reason)
    return stay


def extend(stay: Stay, date_to: date, actor, reason: str = "") -> Stay:
    """Move the departure date; H7 (and room rules) re-checked for the new interval."""
    if stay.status == StayStatus.CANCELLED:
        raise ServiceError(_("Проживание отменено"), code="cancelled")
    if date_to <= stay.date_from:
        raise ServiceError(_("Дата выезда должна быть позже даты заезда"), code="invalid_date")
    with transaction.atomic():
        lock_rooms(room_ids=[stay.bed.room_id])
        ref = _ref_for_stay(stay, camp_id=camp_of_bed(stay.bed) if stay.guest_booking_id else None)
        res = _check_in_context(ref, stay.bed, stay.date_from, date_to, ignore=[stay.id], check_h3=False)
        hard = [m for m in res.violations if m.rule_code.startswith("H")]
        if hard:
            res.violations = hard
            _raise_violation(res)
        before = snapshot(stay)
        stay.date_to = date_to
        _save_stay(stay)
        log_action(actor, "stay.extend", stay, before=before, after=snapshot(stay), reason=reason,
                   camp=camp_of_bed(stay.bed))
    return stay


def cancel(stay: Stay, actor, reason: str = "") -> Stay:
    """Cancel a proposal (or a future stay): the person goes back to 'Требует решения'."""
    if stay.status == StayStatus.CANCELLED:
        return stay
    if stay.status == StayStatus.CONFIRMED and stay.date_from <= today():
        raise ServiceError(_("Можно отменить только предложение или будущее проживание"), code="not_cancellable")
    with transaction.atomic():
        before = snapshot(stay)
        stay.status = StayStatus.CANCELLED
        stay.save(update_fields=["status", "updated_at"])
        camp_id = camp_of_bed(stay.bed)
        log_action(actor, "stay.cancel", stay, before=before, after=snapshot(stay), reason=reason, camp=camp_id)
        sync_sport_bookings(stay.employee or stay.guest_booking, actor, reason)
        kind = DecisionKind.NO_BED
        if stay.employee_id and stay.employee.is_newcomer:
            kind = DecisionKind.NEWCOMER
        upsert_decision(
            kind=kind, camp_id=camp_id, date_from=stay.date_from, date_to=stay.date_to, rule_code="",
            reason=as_reason("cancelled_proposal", {}, comment=reason), employee=stay.employee,
            guest=stay.guest_booking, import_batch=stay.import_batch, actor=actor,
        )
        if stay.guest_booking_id:
            g = stay.guest_booking
            if not g.stays.filter(ACTIVE).exists():
                g.status = GuestBookingStatus.PENDING
                g.save(update_fields=["status"])
    return stay


# ---------------------------------------------------------------------------
# Cross-app API (called by staff and camps services)
# ---------------------------------------------------------------------------
def sync_sport_bookings(person, actor, reason: str = ""):
    """SP12: after a stay/shift change, future sport bookings that no longer fit are cancelled with notification."""
    if person is None:
        return
    try:
        from apps.sports.services import cancel_conflicting_bookings
    except ImportError:
        return
    transaction.on_commit(lambda: cancel_conflicting_bookings(person, actor, reason))


def release_employee(employee, on_date, actor, reason):
    """Deactivation (Q14): stays from `on_date` are closed (current) or cancelled (future)."""
    released = []
    with transaction.atomic():
        for stay in stay_queryset().filter(ACTIVE, employee=employee, date_to__gt=on_date):
            before = snapshot(stay)
            if stay.date_from >= on_date:
                stay.status = StayStatus.CANCELLED
            else:
                stay.date_to = on_date
            stay.save()
            released.append(stay)
            log_action(actor, "stay.release", stay, before=before, after=snapshot(stay), reason=reason,
                       camp=camp_of_bed(stay.bed))
        resolve_decisions_for({"employee": employee}, on_date, date.max, actor, "released")
    try:
        from apps.sports.services import cancel_conflicting_bookings
    except ImportError:
        cancel_conflicting_bookings = None
    if cancel_conflicting_bookings is not None:
        cancel_conflicting_bookings(employee, actor, reason)
    return released


def handle_room_repair(room, actor):
    """Room put under repair (H5): current/future occupants -> 'Требует решения', future proposals cancelled."""
    return _out_of_service(room.floor.building.camp_id, {"bed__room": room}, "room_repair", {"room": room.code}, actor)


def handle_bed_repair(bed, actor):
    """A single bed under repair or broken (H5): the same as a room under repair, for this bed only."""
    return _out_of_service(bed.room.floor.building.camp_id, {"bed": bed}, "bed_repair", {"bed": bed.code}, actor)


def _out_of_service(camp_id, where: dict, code: str, params: dict, actor):
    on = today()
    decisions = []
    with transaction.atomic():
        for stay in stay_queryset().filter(ACTIVE, date_to__gt=on, **where).order_by("date_from", "id"):
            if stay.status == StayStatus.PROPOSED:
                before = snapshot(stay)
                stay.status = StayStatus.CANCELLED
                stay.save(update_fields=["status", "updated_at"])
                log_action(actor, "stay.cancel", stay, before=before, after=snapshot(stay),
                           reason=render(code, params), camp=camp_id)
            decisions.append(upsert_decision(
                kind=DecisionKind.REPAIR, camp_id=camp_id, date_from=max(stay.date_from, on), date_to=stay.date_to,
                rule_code="H5", reason=as_reason(code, {**params, "stay_id": stay.id}),
                employee=stay.employee, guest=stay.guest_booking, actor=actor,
            ))
    return decisions


# ---------------------------------------------------------------------------
# Guests (RULES 1.5)
# ---------------------------------------------------------------------------
def default_guest_camp_id():
    b = Building.objects.filter(is_guest_default=True).order_by("camp_id", "code").first()
    if b is None:
        b = Building.objects.filter(department_rules__is_guest=True).order_by("camp_id", "code").first()
    if b is not None:
        return b.camp_id
    c = Camp.objects.order_by("id").first()
    return c.id if c else None


def _guest_buildings(camp_id) -> set[int]:
    ids = set(Building.objects.filter(camp_id=camp_id, is_guest_default=True).values_list("id", flat=True))
    ids |= set(BuildingDepartment.objects.filter(is_guest=True, building__camp_id=camp_id).values_list("building_id",
                                                                                                        flat=True))
    return ids


def _mark_guest_assigned(g: GuestBooking, camp_id, actor):
    before = {"status": g.status, "camp": g.camp_id}
    g.status = GuestBookingStatus.ASSIGNED
    g.camp_id = camp_id
    g.block_reason = {}
    g.save(update_fields=["status", "camp", "block_reason"])
    log_action(actor, "guest.assigned", g, before=before, after={"status": g.status, "camp": camp_id}, camp=camp_id)


def guest_options(g: GuestBooking, camp_id=None) -> list[dict]:
    camp_id = camp_id or g.camp_id or default_guest_camp_id()
    ref = PersonRef(person=guest_person(g, camp_id), guest=g)
    out = candidates(ref, g.date_from, g.date_to, camp_id=camp_id, only_ok=True)
    guest_b = _guest_buildings(camp_id)
    bed_buildings = dict(Bed.objects.filter(id__in=[o["bed_id"] for o in out]).values_list(
        "id", "room__floor__building_id"))
    for o in out:
        o["is_default"] = bed_buildings.get(o["bed_id"]) in guest_b or g.sex == "F"
    out.sort(key=lambda o: (not o["is_default"], -o["score"], o["bed_code"]))
    return [{"bed_id": o["bed_id"], "bed_code": o["bed_code"], "room_code": o["room_code"],
             "building_code": o["building_code"], "score": o["score"], "is_default": o["is_default"],
             "warnings": o["warnings"]} for o in out]


def guest_assign(g: GuestBooking, bed: Bed, actor, camp_id=None, reason: str = "") -> Stay:
    if g.status == GuestBookingStatus.CANCELLED:
        raise ServiceError(_("Бронь отменена"), code="cancelled")
    camp_id = camp_id or camp_of_bed(bed)
    ref = PersonRef(person=guest_person(g, camp_id), guest=g)
    return assign(ref, bed, g.date_from, g.date_to, actor, reason=reason or "guest", source=StaySource.MANUAL)


def guest_assign_group(bookings: list[GuestBooking], camp_id: int, actor, bed_ids=None) -> list[Stay]:
    """Place a group of one organization in adjacent rooms. All or nothing."""
    bookings = sorted(bookings, key=lambda g: (g.sex != "F", g.date_from, g.external_id))
    if not bookings:
        return []
    d_from = min(g.date_from for g in bookings)
    d_to = max(g.date_to for g in bookings)
    with transaction.atomic():
        lock_rooms(camp_ids=[camp_id])
        ctx, beds = load_context({camp_id}, d_from, d_to,
                                 person_filters=[Q(guest_booking_id__in=[g.id for g in bookings])])
        pool = [ctx.beds[i] for i in bed_ids if i in ctx.beds] if bed_ids else None
        guest_b = _guest_buildings(camp_id)
        chosen: list[tuple[GuestBooking, eng.CheckResult]] = []
        used_rooms: list[str] = []
        failed = []
        for g in bookings:
            if g.status == GuestBookingStatus.CANCELLED:
                continue
            person = guest_person(g, camp_id)
            source = pool if pool is not None else ctx.sorted_beds()
            results = [eng.check_bed(person, b, g.date_from, g.date_to, ctx) for b in source]
            ok = [r for r in results if r.ok]
            if not ok:
                failed.append(g)
                continue

            def key(r, _used=tuple(used_rooms), _female=person.sex == "F"):
                in_group = r.bed.room_code in _used
                default = r.bed.building_id in guest_b or _female
                near = min((abs(_room_index(r.bed.room_code) - _room_index(c)) for c in _used), default=0)
                return (not in_group, not default, near, -r.score, r.bed.code)

            best = min(ok, key=key)
            chosen.append((g, best))
            used_rooms.append(best.bed.room_code)
            ctx.add_stay(eng._stay_from(person, best.bed.id, g.date_from, g.date_to))
        if failed:
            raise RuleViolation("H6", render("guest_shortage", {"missing": len(failed), "date": d_from}), {
                "missing": len(failed), "bookings": [g.external_id for g in failed],
            })
        stays = []
        org = bookings[0].organization
        for g, res in chosen:
            stay = Stay(
                bed=beds[res.bed.id], guest_booking=g, date_from=g.date_from, date_to=g.date_to,
                status=StayStatus.CONFIRMED, source=StaySource.MANUAL, score=res.score,
                reason=as_reason("guest_group", {"organization": org}), rules_applied=res.rules_applied,
                confirmed_by=actor if getattr(actor, "pk", None) else None, confirmed_at=timezone.now(),
            )
            _save_stay(stay, res.bed.code)
            stays.append(stay)
            log_action(actor, "stay.assign", stay, after=snapshot(stay), reason="guest_group", camp=camp_id)
            resolve_decisions_for({"guest_booking": g}, g.date_from, g.date_to, actor, "assigned")
            _mark_guest_assigned(g, camp_id, actor)
    for s in stays:
        _notify_person(s, "bed_assigned")
    return stays


def _room_index(code: str) -> int:
    digits = "".join(ch for ch in code.rsplit("-", 1)[-1] if ch.isdigit())
    return int(digits) if digits else 0


def _free_beds_per_day(camp_id, d_from, d_to):
    """{date: {"female": n, "guest": n}} free beds for guests: female floors and guest (non-female) buildings."""
    beds = list(bed_queryset().filter(room__floor__building__camp_id=camp_id, room__status=RoomStatus.ACTIVE,
                                      status=BedStatus.ACTIVE))
    guest_b = _guest_buildings(camp_id)
    if not guest_b:
        guest_b = {b.room.floor.building_id for b in beds}
    female = {b.id for b in beds if b.room.floor.is_female}
    male = {b.id for b in beds if not b.room.floor.is_female and b.room.floor.building_id in guest_b}
    busy = defaultdict(set)
    for bed_id, sf, st in Stay.objects.filter(ACTIVE, bed_id__in=female | male, date_from__lt=d_to,
                                              date_to__gt=d_from).values_list("bed_id", "date_from", "date_to"):
        day = max(sf, d_from)
        while day < min(st, d_to):
            busy[day].add(bed_id)
            day += timedelta(days=1)
    out = {}
    day = d_from
    while day < d_to:
        out[day] = {"female": len(female - busy[day]), "guest": len(male - busy[day])}
        day += timedelta(days=1)
    return out


def _unassigned_guest_bookings(camp_id, d_from, d_to):
    qs = GuestBooking.objects.filter(
        status__in=[GuestBookingStatus.PENDING, GuestBookingStatus.BLOCKED], date_from__lt=d_to, date_to__gt=d_from
    )
    if camp_id == default_guest_camp_id():
        qs = qs.filter(Q(camp_id=camp_id) | Q(camp__isnull=True))
    else:
        qs = qs.filter(camp_id=camp_id)
    return list(qs.order_by("date_from", "external_id"))


def guest_shortage(d_from, d_to, camp_id=None) -> list[dict]:
    camp_id = camp_id or default_guest_camp_id()
    free = _free_beds_per_day(camp_id, d_from, d_to)
    bookings = _unassigned_guest_bookings(camp_id, d_from, d_to)
    out = []
    for day, f in sorted(free.items()):
        fem = sum(1 for g in bookings if g.sex == "F" and g.date_from <= day < g.date_to)
        men = sum(1 for g in bookings if g.sex != "F" and g.date_from <= day < g.date_to)
        missing = max(0, fem - f["female"]) + max(0, men - f["guest"])
        out.append({"date": day.isoformat(), "female_needed": fem, "female_free": f["female"],
                    "total_needed": fem + men, "total_free": f["female"] + f["guest"], "missing": missing})
    return out


def refresh_guest_blocking(camp_id=None, actor=None, d_from=None, d_to=None) -> dict:
    """RULES 1.5: bookings that cannot get a bed on some date are blocked, with how many beds are missing."""
    camp_id = camp_id or default_guest_camp_id()
    bookings_all = GuestBooking.objects.filter(status__in=[GuestBookingStatus.PENDING, GuestBookingStatus.BLOCKED])
    if not bookings_all.exists():
        return {"blocked": 0, "unblocked": 0}
    d_from = d_from or min(g.date_from for g in bookings_all)
    d_to = d_to or max(g.date_to for g in bookings_all)
    free = _free_beds_per_day(camp_id, d_from, d_to)
    remaining = {day: dict(v) for day, v in free.items()}
    bookings = _unassigned_guest_bookings(camp_id, d_from, d_to)
    missing_by_day = defaultdict(lambda: {"female": 0, "guest": 0})
    blocked, unblocked = 0, 0
    with transaction.atomic():
        for g in bookings:
            pool = "female" if g.sex == "F" else "guest"
            days = [d for d in remaining if g.date_from <= d < g.date_to]
            short = [d for d in days if remaining[d][pool] <= 0]
            if short:
                for d in short:
                    missing_by_day[d][pool] += 1
                code = "guest_shortage_female" if pool == "female" else "guest_shortage"
                reason = as_reason(code, {"missing": 1, "date": short[0], "dates": [d.isoformat() for d in short]})
                if g.status != GuestBookingStatus.BLOCKED or g.block_reason.get("params") != reason["params"]:
                    before = {"status": g.status}
                    g.status = GuestBookingStatus.BLOCKED
                    g.block_reason = reason
                    g.save(update_fields=["status", "block_reason"])
                    log_action(actor, "guest.blocked", g, before=before, after={"status": g.status},
                               reason=reason["text"], camp=camp_id)
                    upsert_decision(kind=DecisionKind.GUEST_SHORTAGE, camp_id=camp_id, date_from=g.date_from,
                                    date_to=g.date_to, rule_code="H6", reason=reason, guest=g, actor=actor)
                blocked += 1
                continue
            for d in days:
                remaining[d][pool] -= 1
            if g.status == GuestBookingStatus.BLOCKED:
                g.status = GuestBookingStatus.PENDING
                g.block_reason = {}
                g.save(update_fields=["status", "block_reason"])
                log_action(actor, "guest.unblocked", g, after={"status": g.status}, camp=camp_id)
                resolve_decisions_for({"guest_booking": g}, g.date_from, g.date_to, actor, "unblocked")
                unblocked += 1
    return {"blocked": blocked, "unblocked": unblocked,
            "missing": {d.isoformat(): v for d, v in sorted(missing_by_day.items())}}


def create_guest_booking(data: dict, actor) -> GuestBooking:
    with transaction.atomic():
        if not data.get("external_id"):
            data["external_id"] = _next_guest_external_id()
        g = GuestBooking.objects.create(**data)
        log_action(actor, "guest.create", g, after=snapshot(g, ["external_id", "full_name", "sex", "organization",
                                                                 "date_from", "date_to", "camp"]), camp=g.camp_id)
        refresh_guest_blocking(g.camp_id, actor)
    g.refresh_from_db()
    return g


def update_guest_booking(g: GuestBooking, data: dict, actor) -> GuestBooking:
    with transaction.atomic():
        before = snapshot(g)
        for k, v in data.items():
            setattr(g, k, v)
        g.save()
        log_action(actor, "guest.update", g, before=before, after=snapshot(g), camp=g.camp_id)
        refresh_guest_blocking(g.camp_id, actor)
    g.refresh_from_db()
    return g


def cancel_guest_booking(g: GuestBooking, actor, reason: str = "") -> GuestBooking:
    with transaction.atomic():
        before = snapshot(g)
        for stay in g.stays.filter(ACTIVE, date_to__gt=today()):
            s_before = snapshot(stay)
            if stay.date_from >= today():
                stay.status = StayStatus.CANCELLED
            else:
                stay.date_to = today()
            stay.save()
            log_action(actor, "stay.release", stay, before=s_before, after=snapshot(stay), reason=reason,
                       camp=camp_of_bed(stay.bed))
        g.status = GuestBookingStatus.CANCELLED
        g.save(update_fields=["status"])
        resolve_decisions_for({"guest_booking": g}, date.min, date.max, actor, "cancelled")
        log_action(actor, "guest.cancel", g, before=before, after=snapshot(g), reason=reason, camp=g.camp_id)
        refresh_guest_blocking(g.camp_id, actor)
    return g


def _next_guest_external_id() -> str:
    best = 0
    prefix = ""
    for ext in GuestBooking.objects.values_list("external_id", flat=True):
        head, _sep, tail = ext.rpartition("-")
        if tail.isdigit() and int(tail) >= best:
            best, prefix = int(tail), head
    width = 3
    return f"{prefix or 'G'}-{best + 1:0{width}d}"


def reissue_guest_code(g: GuestBooking, actor) -> str:
    code = f"{secrets.randbelow(10**6):06d}"
    g.access_code_hash = make_password(code)
    g.save(update_fields=["access_code_hash"])
    log_action(actor, "guest.reissue_code", g, camp=g.camp_id)
    return code


# ---------------------------------------------------------------------------
# Rules config
# ---------------------------------------------------------------------------
def update_rule(rule: RuleConfig, data: dict, actor) -> RuleConfig:
    before = snapshot(rule)
    for k in ("enabled", "is_hard", "weight", "params"):
        if k in data:
            setattr(rule, k, data[k])
    rule.save()
    log_action(actor, "rule.update", rule, before=before, after=snapshot(rule))
    return rule


# ---------------------------------------------------------------------------
# Read models: floor map, bed card, timeline, my bed
# ---------------------------------------------------------------------------
def _stays_on(qs, on: date):
    return qs.filter(ACTIVE, date_from__lte=on, date_to__gt=on)


def floor_map(floor, on: date) -> dict:
    from .serializers import employee_person as emp_dict
    from .serializers import short_stay_dict

    building = floor.building
    rooms = list(Room.objects.filter(floor=floor).order_by("code"))
    beds = list(bed_queryset().filter(room__floor=floor).select_related("partner_a__department",
                                                                         "partner_b__department"))
    stays = list(stay_queryset().filter(ACTIVE, bed__room__floor=floor, date_to__gt=on).order_by("date_from"))
    current, nxt = {}, {}
    for s in stays:
        if s.date_from <= on < s.date_to:
            current[s.bed_id] = s
        elif s.date_from > on and s.bed_id not in nxt:
            nxt[s.bed_id] = s
    beds_by_room = defaultdict(list)
    for b in beds:
        beds_by_room[b.room_id].append(b)
    out_rooms = []
    for r in rooms:
        out_beds = []
        shifts = set()
        for b in sorted(beds_by_room[r.id], key=lambda x: x.number):
            s = current.get(b.id)
            if r.status != RoomStatus.ACTIVE or b.status != BedStatus.ACTIVE:
                state = "repair"
            elif s is not None:
                state = "guest" if s.guest_booking_id else "occupied"
                if s.employee_id:
                    shifts.add(s.employee.shift)
            elif b.is_assigned:
                state = "partner_away"
            else:
                state = "free"
            out_beds.append({
                "id": b.id, "code": b.code, "number": b.number, "state": state, "status": b.status, "is_assigned": b.is_assigned,
                # Free today but someone is already booked to arrive later.
                "booked": s is None and b.id in nxt and state != "repair",
                # Stay proposed by the engine, not yet confirmed by the commandant.
                "pending": s is not None and s.status == StayStatus.PROPOSED,
                "partners": [emp_dict(p) for p in (b.partner_a, b.partner_b) if p is not None],
                "stay": short_stay_dict(s), "next_stay": short_stay_dict(nxt.get(b.id)),
            })
        if not shifts:
            shifts = {p.shift for b in beds_by_room[r.id] for p in (b.partner_a, b.partner_b) if p is not None}
        out_rooms.append({
            "id": r.id, "code": r.code, "capacity": r.capacity, "status": r.status, "plan_x": r.plan_x,
            "plan_y": r.plan_y, "plan_side": r.plan_side, "shift": next(iter(shifts)) if len(shifts) == 1 else None,
            "beds": out_beds,
        })
    return {
        "floor": {"id": floor.id, "number": floor.number, "is_female": floor.is_female,
                  "building": {"id": building.id, "code": building.code, "camp_id": building.camp_id}},
        "date": on.isoformat(),
        "rooms": out_rooms,
    }


def bed_card(bed: Bed, on: date) -> dict:
    from .serializers import bed_short_dict, stay_dict
    from .serializers import employee_person as emp_dict

    room = bed.room
    stays = list(stay_queryset().filter(bed=bed).exclude(status=StayStatus.CANCELLED).order_by("date_from"))
    current = next((s for s in stays if s.date_from <= on < s.date_to), None)
    return {
        "bed": bed_short_dict(bed),
        "room": {"id": room.id, "code": room.code, "capacity": room.capacity, "status": room.status,
                 "floor_id": room.floor_id, "is_female": room.floor.is_female},
        "partners": [emp_dict(p) for p in (bed.partner_a, bed.partner_b) if p is not None],
        "current": stay_dict(current),
        "history": [stay_dict(s) for s in reversed(stays) if s.date_to <= on],
        "future": [stay_dict(s) for s in stays if s.date_from > on],
    }


def timeline(camp_ids, d_from: date, d_to: date, building_id=None) -> dict:
    from .serializers import stay_person

    beds = bed_queryset()
    if camp_ids is not None:
        beds = beds.filter(room__floor__building__camp_id__in=camp_ids)
    if building_id:
        beds = beds.filter(room__floor__building_id=building_id)
    beds = list(beds.order_by("code"))
    stays = stay_queryset().filter(ACTIVE, bed__in=beds, date_from__lt=d_to, date_to__gt=d_from)
    shortages = []
    camps = camp_ids if camp_ids is not None else list(Camp.objects.values_list("id", flat=True))
    for camp_id in camps:
        if not _unassigned_guest_bookings(camp_id, d_from, d_to):
            continue
        for row in guest_shortage(d_from, d_to, camp_id):
            if row["missing"] <= 0:
                continue
            fem_missing = max(0, row["female_needed"] - row["female_free"])
            if fem_missing:
                shortages.append({"date": row["date"], "camp_id": camp_id, "kind": "female", "needed": row["female_needed"],
                                  "free": row["female_free"], "missing": fem_missing})
            guest_missing = row["missing"] - fem_missing
            if guest_missing:
                shortages.append({"date": row["date"], "camp_id": camp_id, "kind": "guest",
                                  "needed": row["total_needed"] - row["female_needed"],
                                  "free": row["total_free"] - row["female_free"], "missing": guest_missing})
    return {
        "from": d_from.isoformat(), "to": d_to.isoformat(),
        "beds": [{"id": b.id, "code": b.code, "room_code": b.room.code, "building_code": b.room.floor.building.code,
                  "floor_is_female": b.room.floor.is_female, "room_status": b.room.status} for b in beds],
        "items": [{"bed_id": s.bed_id, "stay_id": s.id, "person": stay_person(s), "date_from": s.date_from.isoformat(),
                   "date_to": s.date_to.isoformat(), "status": s.status,
                   "kind": "employee" if s.employee_id else "guest"} for s in stays],
        "shortages": shortages,
    }


def my_floor(user, on: date) -> dict | None:
    """The worker's (or guest's) own floor for the 3D "My bed" view.

    Same shape as floor_map, but anonymized: only bed states and which bed is the user's.
    No names, partners or stays of other people leave the server.
    """
    if user.employee_id:
        filt = Q(employee_id=user.employee_id)
    elif user.guest_booking_id:
        filt = Q(guest_booking_id=user.guest_booking_id)
    else:
        return None
    stays = stay_queryset().filter(filt).filter(ACTIVE, date_to__gt=on).order_by("date_from")
    current = next((s for s in stays if s.date_from <= on), None)
    ref = current or next((s for s in stays if s.date_from > on), None)
    if ref is None:
        return None
    floor = Floor.objects.select_related("building").get(pk=ref.bed.room.floor_id)
    data = floor_map(floor, on if current else ref.date_from)
    for room in data["rooms"]:
        room["shift"] = None
        for bed in room["beds"]:
            bed["mine"] = bed["id"] == ref.bed_id
            bed["partners"] = []
            bed["stay"] = None
            bed["next_stay"] = None
    data["my_bed_id"] = ref.bed_id
    data["my_room_id"] = ref.bed.room_id
    return data


def my_bed(user, on: date) -> dict:
    from .serializers import employee_person as emp_dict
    from .serializers import guest_person, stay_dict, stay_person

    if user.employee_id:
        filt = Q(employee_id=user.employee_id)
        me = emp_dict(Employee.objects.select_related("department").get(pk=user.employee_id))
    elif user.guest_booking_id:
        filt = Q(guest_booking_id=user.guest_booking_id)
        booking = user.guest_booking
        # Guest pass shows purpose and the booked period next to the common person fields.
        me = {**guest_person(booking), "purpose": booking.purpose,
              "date_from": booking.date_from.isoformat(), "date_to": booking.date_to.isoformat()}
    else:
        return {"me": None, "stay": None, "next_stay": None, "partner": None, "roommates": []}
    stays = stay_queryset().filter(filt).filter(ACTIVE, date_to__gt=on).order_by("date_from")
    current = next((s for s in stays if s.date_from <= on), None)
    nxt = next((s for s in stays if s.date_from > on), None)
    partner = None
    if user.employee_id:
        emp = user.employee
        if emp.partner_id:
            partner = emp_dict(Employee.objects.select_related("department").get(pk=emp.partner_id))
    roommates = []
    ref = current or nxt
    if ref is not None:
        day = on if current else ref.date_from
        for s in _stays_on(stay_queryset().filter(bed__room_id=ref.bed.room_id), day).exclude(pk=ref.pk):
            roommates.append({**stay_person(s), "bed_code": s.bed.code})
    return {"me": me, "stay": stay_dict(current), "next_stay": stay_dict(nxt), "partner": partner, "roommates": roommates}


# ---------------------------------------------------------------------------
# Demo: one floor with every bed state, so the 3D views can be shown on seeded data
# ---------------------------------------------------------------------------
def seed_demo_bed_states(floor: Floor, actor, keep_room_id: int | None = None, on: date | None = None) -> dict:
    """Give beds of one floor different states using the regular services (each step is audited).

    Rooms are taken from the end of the floor; the room `keep_room_id` (e.g. the demo worker's) is left alone.
    Returns {state: bed code} of what was made; a step that the rules refuse is reported, not forced.
    """
    on = on or today()
    rooms = [r for r in Room.objects.filter(floor=floor, status=RoomStatus.ACTIVE).order_by("-code") if r.id != keep_room_id]
    stays = {s.bed_id: s for s in stay_queryset().filter(ACTIVE, bed__room__floor=floor, date_from__lte=on, date_to__gt=on)}
    done: dict[str, str] = {}

    def occupied_bed(room):
        return next((b for b in room.beds.order_by("number") if b.id in stays and stays[b.id].employee_id), None)

    def free_up(bed, why):
        stay = stays.pop(bed.id)
        until = stay.date_to  # checkout shortens the stay; the demo re-books up to the original end
        checkout(stay, on, actor, reason=why)
        return stay, until

    steps = ["partner_away", "booked", "pending", "guest", "repair"]
    pool = iter(rooms)
    for state in steps:
        # Next room that still has a resident today (rooms without one are skipped).
        room, bed = next(((r, b) for r in pool if (b := occupied_bed(r)) is not None), (None, None))
        if bed is None:
            break
        try:
            with transaction.atomic():  # a refused step leaves the bed as it was
                _demo_step(state, room, bed, on, actor, free_up)
            done[state] = room.code if state == "repair" else bed.code
        except (RuleViolation, ServiceError, IntegrityError) as e:
            stays.update({s.bed_id: s for s in stay_queryset().filter(ACTIVE, bed=bed, date_from__lte=on, date_to__gt=on)})
            done[state] = f"skipped: {e}"
    return done


def _demo_step(state, room, bed, on, actor, free_up):
    if state == "repair":
        from apps.camps.services import set_room_status

        set_room_status(actor, room, RoomStatus.REPAIR, reason="demo")
    elif state == "partner_away":
        free_up(bed, "demo: partner on shift")
    elif state == "booked":
        old, until = free_up(bed, "demo: booked")
        assign(PersonRef(person=employee_person(old.employee), employee=old.employee), bed,
               on + timedelta(days=3), max(until, on + timedelta(days=10)), actor, reason="demo: booked")
    elif state == "pending":
        old, until = free_up(bed, "demo: pending")
        stay = assign(PersonRef(person=employee_person(old.employee), employee=old.employee), bed,
                      on, until, actor, reason="demo: pending")
        before = snapshot(stay)
        stay.status, stay.confirmed_by, stay.confirmed_at = StayStatus.PROPOSED, None, None
        stay.save(update_fields=["status", "confirmed_by", "confirmed_at", "updated_at"])
        log_action(actor, "stay.propose", stay, before=before, after=snapshot(stay), reason="demo",
                   camp=camp_of_bed(bed))
    elif state == "guest":
        old, _until = free_up(bed, "demo: guest")
        g = create_guest_booking({
            "full_name": "Гость демо", "sex": old.employee.sex, "organization": "Демо",
            "date_from": on, "date_to": on + timedelta(days=5), "camp_id": camp_of_bed(bed),
        }, actor)
        guest_assign(g, bed, actor, reason="demo: guest")
