"""Dashboard and global search. Few aggregate queries; scoped by the user's camps (A6)."""

from collections import defaultdict
from datetime import date, datetime, timedelta

from django.db.models import Count, Q
from django.db.models.functions import TruncWeek
from django.utils import timezone
from django.utils.translation import gettext as _

from apps.audit.services import audit_dict, audit_queryset
from apps.camps.models import Bed, Room
from apps.core.exceptions import ServiceError
from apps.core.permissions import camp_scope


def parse_date(value) -> date:
    if not value:
        return timezone.localdate()
    if isinstance(value, date):
        return value
    try:
        return datetime.strptime(value, "%Y-%m-%d").date()
    except ValueError:
        raise ServiceError(_("Invalid date, expected YYYY-MM-DD"), code="invalid_date")


def _scope(user, camp_param=None):
    """Camp ids the user may see, narrowed by `?camp=`. None = all camps."""
    ids = camp_scope(user)
    if camp_param:
        wanted = int(camp_param)
        return [wanted] if ids is None or wanted in ids else []
    return ids


def _limit(qs, ids, field):
    return qs if ids is None else qs.filter(**{f"{field}__in": ids})


def _active_stays(on: date, ids):
    from apps.housing.models import Stay

    qs = Stay.objects.exclude(status="cancelled")
    return _limit(qs, ids, "bed__room__floor__building__camp")


def occupancy_by_building(on: date, ids) -> list[dict]:
    from apps.camps.models import Building

    beds = (
        _limit(Bed.objects.exclude(room__status="repair").filter(status="active"), ids, "room__floor__building__camp")
        .values("room__floor__building_id")
        .annotate(n=Count("id"))
    )
    beds_by_building = {r["room__floor__building_id"]: r["n"] for r in beds}
    occ = (
        _active_stays(on, ids)
        .filter(date_from__lte=on, date_to__gt=on)
        .exclude(bed__room__status="repair")
        .filter(bed__status="active")
        .values("bed__room__floor__building_id")
        .annotate(n=Count("bed", distinct=True))
    )
    occ_by_building = {r["bed__room__floor__building_id"]: r["n"] for r in occ}
    buildings = _limit(Building.objects.select_related("camp"), ids, "camp").order_by("camp__name", "code")
    result = []
    for b in buildings:
        total = beds_by_building.get(b.pk, 0)
        occupied = occ_by_building.get(b.pk, 0)
        result.append({"camp_id": b.camp_id, "camp": b.camp.name, "building": b.code, "building_id": b.pk, "beds": total,
                       "occupied": occupied, "free": max(0, total - occupied)})
    return result


def arrivals_departures(on: date, ids, days: int = 7) -> list[dict]:
    end = on + timedelta(days=days)
    stays = _active_stays(on, ids)
    arrivals = dict(
        stays.filter(date_from__gte=on, date_from__lt=end).values_list("date_from").annotate(n=Count("id")).order_by()
    )
    departures = dict(stays.filter(date_to__gte=on, date_to__lt=end).values_list("date_to").annotate(n=Count("id")).order_by())
    return [
        {"date": (d := on + timedelta(days=i)).isoformat(), "arrivals": arrivals.get(d, 0), "departures": departures.get(d, 0)}
        for i in range(days)
    ]


def pending_decisions(ids) -> dict:
    from apps.housing.models import PendingDecision

    qs = _limit(PendingDecision.objects.filter(resolved_at__isnull=True), ids, "camp")
    by_kind = {r["kind"]: r["n"] for r in qs.values("kind").annotate(n=Count("id"))}
    return {"total": sum(by_kind.values()), "by_kind": by_kind}


def sport_today(on: date, ids) -> list[dict]:
    from apps.sports.models import Session

    tz = timezone.get_current_timezone()
    start = timezone.make_aware(datetime.combine(on, datetime.min.time()), tz)
    qs = _limit(
        Session.objects.filter(starts_at__gte=start, starts_at__lt=start + timedelta(days=1), is_cancelled=False),
        ids, "section__sport_object__camp",
    )
    qs = qs.select_related("section__sport_object").annotate(
        booked=Count("bookings", filter=Q(bookings__status__in=["booked", "pending"]))
    ).order_by("starts_at")
    return [
        {"session_id": s.pk, "name": s.section.name or s.section.sport_object.name, "starts_at": s.starts_at,
         "booked": s.booked, "capacity": s.capacity}
        for s in qs
    ]


def occupancy_forecast(on: date, ids, days: int = 30) -> list[dict]:
    end = on + timedelta(days=days)
    total = _limit(Bed.objects.exclude(room__status="repair").filter(status="active"), ids, "room__floor__building__camp").count()
    delta = defaultdict(int)
    rows = (
        _active_stays(on, ids)
        .filter(date_from__lt=end, date_to__gt=on)
        .exclude(bed__room__status="repair")
        .filter(bed__status="active")
        .values_list("date_from", "date_to")
    )
    for d_from, d_to in rows:
        delta[max(d_from, on)] += 1
        delta[min(d_to, end)] -= 1
    result, current = [], 0
    for i in range(days):
        d = on + timedelta(days=i)
        current += delta.get(d, 0)
        result.append({"date": d.isoformat(), "occupied": current, "total": total})
    return result


def sport_weekly(on: date, ids, weeks: int = 8) -> list[dict]:
    from apps.sports.models import Booking

    tz = timezone.get_current_timezone()
    monday = on - timedelta(days=on.weekday())
    start_day = monday - timedelta(weeks=weeks - 1)
    start = timezone.make_aware(datetime.combine(start_day, datetime.min.time()), tz)
    qs = _limit(
        Booking.objects.filter(session__starts_at__gte=start, attendance__in=["attended", "no_show"]),
        ids, "session__section__sport_object__camp",
    )
    rows = qs.annotate(week=TruncWeek("session__starts_at")).values("week").annotate(
        attended=Count("id", filter=Q(attendance="attended")), no_show=Count("id", filter=Q(attendance="no_show"))
    )
    by_week = {r["week"].date().isoformat() if hasattr(r["week"], "date") else str(r["week"]): r for r in rows}
    return [
        {"week": (w := (start_day + timedelta(weeks=i)).isoformat()), "attended": by_week.get(w, {}).get("attended", 0),
         "no_show": by_week.get(w, {}).get("no_show", 0)}
        for i in range(weeks)
    ]


def import_funnel(on: date) -> dict:
    """Sum of recent applied imports: rows uploaded -> placed -> needing a decision."""
    from apps.imports.models import ImportBatch

    since = timezone.now() - timedelta(days=30)
    uploaded = allocated = pending = 0
    for stats in ImportBatch.objects.filter(status="applied", uploaded_at__gte=since).values_list("stats", flat=True):
        stats = stats or {}
        uploaded += int(stats.get("arrival", 0) or 0)
        allocated += int(stats.get("allocated", 0) or 0) + int(stats.get("own_bed", 0) or 0)
        pending += int(stats.get("pending", 0) or 0)
    return {"uploaded": uploaded, "allocated": allocated, "pending": pending}


def build_dashboard(user, params) -> dict:
    on = parse_date(params.get("date"))
    ids = _scope(user, params.get("camp"))
    return {
        "date": on.isoformat(),
        "occupancy": occupancy_by_building(on, ids),
        "arrivals_7d": arrivals_departures(on, ids),
        "pending": pending_decisions(ids),
        "sport_today": sport_today(on, ids),
        "recent_audit": [audit_dict(a) for a in audit_queryset(user, {})[:10]],
        "occupancy_30d": occupancy_forecast(on, ids),
        "sport_weekly": sport_weekly(on, ids),
        "import_funnel": import_funnel(on),
    }


# --------------------------------------------------------------------------- search


def search(user, q: str) -> dict:
    from apps.housing.models import GuestBooking, Stay
    from apps.staff.serializers import person_dict
    from apps.staff.services import employees_queryset

    q = (q or "").strip()
    if len(q) < 2:
        return {"people": [], "rooms": [], "bookings": []}
    ids = camp_scope(user)
    today = timezone.localdate()

    people = []
    for e in employees_queryset(user, {"search": q})[:20]:
        data = person_dict(e)
        data["bed_code"] = e.bed_code
        people.append(data)

    guests_qs = GuestBooking.objects.filter(
        Q(full_name__icontains=q) | Q(external_id__icontains=q) | Q(organization__icontains=q)
    )
    if ids is not None:
        guests_qs = guests_qs.filter(Q(camp__in=ids) | Q(camp__isnull=True))
    guests = list(guests_qs.select_related("camp")[:20])
    guest_beds = dict(
        Stay.objects.filter(guest_booking__in=guests, date_from__lte=today, date_to__gt=today)
        .exclude(status="cancelled").values_list("guest_booking_id", "bed__code")
    )
    for g in guests:
        people.append({
            "type": "guest", "id": g.pk, "tab_number": None, "external_id": g.external_id, "full_name": g.full_name,
            "sex": g.sex, "department": None, "position": g.purpose, "category": None, "shift": None, "rotation_group": "",
            "camp_id": g.camp_id, "organization": g.organization, "bed_code": guest_beds.get(g.pk),
        })

    rooms = _limit(Room.objects.filter(code__icontains=q), ids, "floor__building__camp")[:20]
    return {
        "people": people,
        "rooms": [{"id": r.pk, "code": r.code, "floor_id": r.floor_id} for r in rooms],
        "bookings": [{"id": g.pk, "external_id": g.external_id, "full_name": g.full_name} for g in guests],
    }
