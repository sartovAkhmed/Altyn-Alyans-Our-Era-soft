"""Report registry for the export builder (SPEC §12). Each report: selectable fields + a row builder.

Row builders return `list[dict]` keyed by field key; they are scoped by the user's camps (A6, A9).
"""

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date

from django.db.models import Q
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.camps.models import Bed
from apps.core.permissions import camp_scope


@dataclass
class Report:
    code: str
    title: str
    fields: list[tuple[str, str]]  # (key, label)
    build: Callable = field(repr=False, default=None)
    filters: list[str] = field(default_factory=list)

    def default_keys(self) -> list[str]:
        return [k for k, _label in self.fields]


def _date(filters: dict, key: str = "date") -> date:
    value = filters.get(key)
    if not value:
        return timezone.localdate()
    return value if isinstance(value, date) else date.fromisoformat(str(value))


def _ids(user, filters):
    """Camp ids the user may export (A6), narrowed by the `camp` filter. None = all camps."""
    ids = camp_scope(user)
    if filters.get("camp"):
        wanted = int(filters["camp"])
        ids = [wanted] if ids is None or wanted in ids else []
    return ids


def _limit(qs, ids, path):
    return qs if ids is None else qs.filter(**{f"{path}__in": ids})


def _bed_filters(qs, filters, prefix="bed__room__floor__building"):
    if filters.get("building"):
        qs = qs.filter(**{f"{prefix}_id": filters["building"]})
    return qs


# --------------------------------------------------------------------------- housing_on_date


def _housing_on_date(user, filters):
    from apps.housing.models import Stay

    on = _date(filters)
    ids = _ids(user, filters)
    qs = Stay.objects.filter(date_from__lte=on, date_to__gt=on).exclude(status="cancelled").select_related(
        "bed__room__floor__building__camp", "employee__department", "guest_booking"
    )
    qs = _bed_filters(_limit(qs, ids, "bed__room__floor__building__camp"), filters)
    rows = []
    for s in qs.order_by("bed__code"):
        b = s.bed
        e, g = s.employee, s.guest_booking
        rows.append({
            "camp": b.room.floor.building.camp.name, "building": b.room.floor.building.code, "floor": b.room.floor.number,
            "room": b.room.code, "bed": b.code,
            "person_type": "employee" if e else "guest",
            "tab_number": e.tab_number if e else g.external_id,
            "full_name": e.full_name if e else g.full_name,
            "sex": e.sex if e else g.sex,
            "department": (e.department.name if e and e.department_id else (g.organization if g else "")),
            "shift": e.shift if e else "",
            "date_from": s.date_from, "date_to": s.date_to, "status": s.status,
        })
    return rows


# --------------------------------------------------------------------------- free_beds


def _free_beds(user, filters):
    from apps.housing.models import Stay

    on = _date(filters)
    ids = _ids(user, filters)
    busy = Stay.objects.filter(date_from__lte=on, date_to__gt=on).exclude(status="cancelled").values("bed_id")
    qs = Bed.objects.exclude(pk__in=busy).exclude(room__status="repair").filter(status="active").select_related("room__floor__building__camp",
                                                                                         "partner_a", "partner_b")
    qs = _limit(qs, ids, "room__floor__building__camp")
    if filters.get("building"):
        qs = qs.filter(room__floor__building_id=filters["building"])
    if filters.get("female_only") in (True, "1", "true"):
        qs = qs.filter(room__floor__is_female=True)
    return [
        {
            "camp": b.room.floor.building.camp.name, "building": b.room.floor.building.code, "floor": b.room.floor.number,
            "floor_is_female": b.room.floor.is_female, "room": b.room.code, "bed": b.code,
            "assigned_to": ", ".join(p.full_name for p in (b.partner_a, b.partner_b) if p),
        }
        for b in qs.order_by("code")
    ]


# --------------------------------------------------------------------------- shortage


def _shortage(user, filters):
    from apps.housing.models import PendingDecision

    ids = _ids(user, filters)
    qs = PendingDecision.objects.select_related("employee", "guest_booking", "camp")
    qs = _limit(qs, ids, "camp")
    if filters.get("kind"):
        qs = qs.filter(kind=filters["kind"])
    if str(filters.get("resolved", "0")).lower() not in ("1", "true"):
        qs = qs.filter(resolved_at__isnull=True)
    rows = []
    for d in qs.order_by("-created_at"):
        e, g = d.employee, d.guest_booking
        rows.append({
            "camp": d.camp.name if d.camp else "", "kind": d.kind,
            "tab_number": e.tab_number if e else (g.external_id if g else ""),
            "full_name": e.full_name if e else (g.full_name if g else ""),
            "date_from": d.date_from, "date_to": d.date_to, "rule_code": d.rule_code,
            "reason": (d.reason or {}).get("text", ""), "created_at": timezone.localtime(d.created_at).strftime("%Y-%m-%d %H:%M"),
        })
    return rows


# --------------------------------------------------------------------------- employees


def _employees(user, filters):
    from apps.staff.services import employees_queryset

    qs = employees_queryset(user, filters)
    return [
        {
            "tab_number": e.tab_number, "full_name": e.full_name, "sex": e.sex,
            "department": e.department.name if e.department_id else "", "position": e.position, "category": e.category,
            "shift": e.shift, "rotation_group": e.rotation_group, "camp": e.camp.name, "email": e.email or "",
            "bed": e.bed_code or "", "is_active": e.is_active,
        }
        for e in qs.select_related("camp")
    ]


# --------------------------------------------------------------------------- sport_attendance


def _sport_attendance(user, filters):
    from apps.sports.models import Booking

    ids = _ids(user, filters)
    qs = Booking.objects.select_related("session__section__sport_object__camp", "user__employee", "user__guest_booking")
    qs = _limit(qs, ids, "session__section__sport_object__camp")
    if filters.get("from"):
        qs = qs.filter(session__starts_at__date__gte=filters["from"])
    if filters.get("to"):
        qs = qs.filter(session__starts_at__date__lte=filters["to"])
    if filters.get("section"):
        qs = qs.filter(session__section_id=filters["section"])
    if filters.get("status"):
        qs = qs.filter(status=filters["status"])
    else:
        qs = qs.filter(~Q(status="cancelled"))
    rows = []
    for b in qs.order_by("session__starts_at", "id"):
        s = b.session
        u = b.user
        rows.append({
            "date": timezone.localtime(s.starts_at).strftime("%Y-%m-%d"),
            "time": timezone.localtime(s.starts_at).strftime("%H:%M"),
            "camp": s.section.sport_object.camp.name, "object": s.section.sport_object.name,
            "section": s.section.name or str(s.section), "person": u.employee.full_name if u.employee_id else u.get_full_name() or u.username,
            "tab_number": u.employee.tab_number if u.employee_id else "",
            "seat": b.seat_code, "status": b.status, "attendance": b.attendance,
        })
    return rows


REPORTS: dict[str, Report] = {
    r.code: r
    for r in [
        Report("housing_on_date", _("Housing on a date"), [
            ("camp", _("Camp")), ("building", _("Building")), ("floor", _("Floor")), ("room", _("Room")), ("bed", _("Bed")),
            ("person_type", _("Type")), ("tab_number", _("Tab number / booking")), ("full_name", _("Full name")), ("sex", _("Sex")),
            ("department", _("Department / organization")), ("shift", _("Shift")), ("date_from", _("Arrival date")),
            ("date_to", _("Departure date")), ("status", _("Status")),
        ], _housing_on_date, ["date", "camp", "building"]),
        Report("free_beds", _("Free beds"), [
            ("camp", _("Camp")), ("building", _("Building")), ("floor", _("Floor")), ("floor_is_female", _("Female floor")),
            ("room", _("Room")), ("bed", _("Bed")), ("assigned_to", _("Assigned to")),
        ], _free_beds, ["date", "camp", "building", "female_only"]),
        Report("shortage", _("Not enough beds (needs a decision)"), [
            ("camp", _("Camp")), ("kind", _("Kind")), ("tab_number", _("Tab number / booking")), ("full_name", _("Full name")),
            ("date_from", _("Arrival date")), ("date_to", _("Departure date")), ("rule_code", _("Rule")), ("reason", _("Reason")),
            ("created_at", _("Created")),
        ], _shortage, ["camp", "kind", "resolved"]),
        Report("employees", _("Employees directory"), [
            ("tab_number", _("Tab number")), ("full_name", _("Full name")), ("sex", _("Sex")), ("department", _("Department")),
            ("position", _("Position")), ("category", _("Category")), ("shift", _("Shift")),
            ("rotation_group", _("Rotation group")), ("camp", _("Camp")), ("email", _("Email")), ("bed", _("Bed")),
            ("is_active", _("Active")),
        ], _employees, ["search", "camp", "department", "shift", "sex", "category", "is_active"]),
        Report("sport_attendance", _("Sport attendance"), [
            ("date", _("Date")), ("time", _("Time")), ("camp", _("Camp")), ("object", _("Sport object")),
            ("section", _("Section")), ("person", _("Person")), ("tab_number", _("Tab number")), ("seat", _("Seat")),
            ("status", _("Booking status")), ("attendance", _("Attendance")),
        ], _sport_attendance, ["from", "to", "camp", "section", "status"]),
    ]
}
