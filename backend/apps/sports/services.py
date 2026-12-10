"""Sports business logic (RULES.md part 2, SP1..SP18). Views and serializers only call these functions.

Public functions used by other apps:
    cancel_conflicting_bookings(person, actor, reason) -> list[Booking]   # SP12: shift / stay changed
    cancel_all_future_bookings(user, actor, reason) -> list[Booking]      # SP12: deactivation, stay cancelled
    generate_sessions(section, weeks=4, start_date=None, actor=None) -> int
    seed_hook()                                                           # called by seed_materials
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework import status

from apps.accounts.models import Role, User
from apps.audit.services import log_action
from apps.audit.services import snapshot as _audit_snapshot
from apps.core.exceptions import RuleViolation, ServiceError
from apps.notifications.models import NotificationKind
from apps.notifications.services import notify

from .models import (
    Attendance,
    Booking,
    BookingStatus,
    Interest,
    LayoutTemplate,
    ScheduleTemplate,
    Section,
    Session,
    SportObject,
)

ACTIVE_STATUSES = (BookingStatus.BOOKED, BookingStatus.PENDING)

# SP5: shift working hours (local time). End <= start means the shift ends the next day.
SHIFT_HOURS = {"DAY": (time(8, 0), time(20, 0)), "NIGHT": (time(20, 0), time(8, 0))}

# SP13: attendance window for instructors.
ATTENDANCE_OPENS_BEFORE = timedelta(minutes=15)
ATTENDANCE_CLOSES_AFTER = timedelta(hours=2)

# SP18: offline session lifetime (A4); older client timestamps are not trusted.
OFFLINE_MAX_AGE = timedelta(days=7)

DEFAULT_WEEKS = 4

# SP21: limits of a section with teams (the 3D field has at most 14 lockers in a team room).
MAX_TEAMS = 16
MAX_TEAM_SIZE = 14


# ---------------------------------------------------------------- time helpers


def snapshot(instance, fields=None) -> dict:
    """Audit snapshot; `time` values (schedule templates) are stored as ISO strings."""
    return {k: v.isoformat() if isinstance(v, time) else v for k, v in _audit_snapshot(instance, fields).items()}


def tz() -> ZoneInfo:
    return ZoneInfo(settings.TIME_ZONE)


def local_date(dt: datetime) -> date:
    return timezone.localtime(dt, tz()).date()


def at(d: date, t: time) -> datetime:
    return datetime.combine(d, t, tzinfo=tz())


def today() -> date:
    return timezone.localdate()


def day_bounds(d_from: date, d_to: date) -> tuple[datetime, datetime]:
    """[start of d_from, start of d_to + 1) in local time."""
    return at(d_from, time(0)), at(d_to + timedelta(days=1), time(0))


# ---------------------------------------------------------------- roles and scope


def is_sport_admin(user) -> bool:
    return bool(user and user.is_authenticated and user.role in (Role.SUPERADMIN, Role.SPORT_ADMIN))


def admin_camp_ids(user):
    """Camps a sport admin manages. None = all camps."""
    if user.role == Role.SUPERADMIN:
        return None
    if user.role == Role.SPORT_ADMIN:
        ids = list(user.sport_camps.values_list("id", flat=True))
        return ids or None
    return []


def can_admin_camp(user, camp_id) -> bool:
    if not is_sport_admin(user):
        return False
    ids = admin_camp_ids(user)
    return ids is None or camp_id in ids


def visible_camp_ids(user):
    """Camps whose sport data the user may see (SP1, A6). None = all. Instructors are scoped by section."""
    if user.role in (Role.SUPERADMIN, Role.HR):
        return None
    if user.role == Role.SPORT_ADMIN:
        return admin_camp_ids(user)
    if user.role == Role.INSTRUCTOR:
        return None
    camp_id = user_camp_id(user)
    return [camp_id] if camp_id else []


def scope_sections(qs, user, prefix: str = ""):
    """Filter a queryset by the sections/camps the user may see. `prefix` leads from the model to Section."""
    if user.role == Role.INSTRUCTOR:
        return qs.filter(**{f"{prefix}instructor": user})
    ids = visible_camp_ids(user)
    if ids is None:
        return qs
    return qs.filter(**{f"{prefix}sport_object__camp_id__in": ids})


def user_camp_id(user):
    if user.employee_id:
        return user.employee.camp_id
    if user.guest_booking_id:
        return user.guest_booking.camp_id
    return user.camp_id


def person_name(user) -> str:
    if user.employee_id:
        return user.employee.full_name
    if user.guest_booking_id:
        return user.guest_booking.full_name
    return user.get_full_name() or user.username


def room_codes_for(users, day: date) -> dict:
    """{user_id: room code} for the stays covering `day` (departure day inclusive)."""
    from apps.housing.models import Stay, StayStatus

    users = list(users)
    emp = {u.employee_id: u.pk for u in users if u.employee_id}
    guests = {u.guest_booking_id: u.pk for u in users if u.guest_booking_id}
    if not emp and not guests:
        return {}
    stays = (
        Stay.objects.exclude(status=StayStatus.CANCELLED)
        .filter(date_from__lte=day, date_to__gte=day)
        .filter(Q(employee_id__in=list(emp)) | Q(guest_booking_id__in=list(guests)))
        .select_related("bed__room")
        .order_by("-date_from")
    )
    result = {}
    for s in stays:
        uid = emp.get(s.employee_id) if s.employee_id else guests.get(s.guest_booking_id)
        if uid is not None and uid not in result:
            result[uid] = s.bed.room.code
    return result


def sport_admins_for_camp(camp_id) -> list:
    qs = User.objects.filter(role=Role.SPORT_ADMIN, is_active=True).filter(
        Q(sport_camps__isnull=True) | Q(sport_camps__id=camp_id)
    )
    return list(qs.distinct())


# ---------------------------------------------------------------- layouts and capacity


def layout_slots(obj: SportObject) -> list[str] | None:
    """Seat codes the person can choose. None = no seat choice (cards, or empty layout)."""
    layout = obj.layout or {}
    template = obj.layout_template
    codes: list[str] = []
    if template in (LayoutTemplate.SEATS, LayoutTemplate.GYM):
        for item in layout.get("seats") or layout.get("machines") or []:
            code = item.get("code") if isinstance(item, dict) else item
            if code not in (None, ""):
                codes.append(str(code))
    elif template == LayoutTemplate.TEAMS:
        for team in layout.get("teams") or []:
            tcode = str(team.get("code", ""))
            positions = team.get("positions") or []
            if positions:
                for p in positions:
                    pcode = p.get("code") if isinstance(p, dict) else p
                    codes.append(f"{tcode}-{pcode}")
            else:
                codes.extend(f"{tcode}-{i}" for i in range(1, int(team.get("size") or 0) + 1))
    return codes or None


def team_codes(obj: SportObject) -> list[str]:
    if obj.layout_template != LayoutTemplate.TEAMS:
        return []
    return [str(t.get("code", "")) for t in (obj.layout or {}).get("teams") or []]


TEAM_SPORTS = ("football", "volleyball", "basketball")  # 3D scene of a field with teams (layout["sport"])


def validate_layout(template: str, layout) -> None:
    if layout in (None, ""):
        return
    if not isinstance(layout, dict):
        raise ServiceError(_("Layout must be an object"), code="invalid_layout")
    if template == LayoutTemplate.TEAMS and layout.get("sport") not in (None, *TEAM_SPORTS):
        raise ServiceError(_("Unknown sport for the field"), code="invalid_layout")
    probe = SportObject(layout_template=template, layout=layout)
    slots = layout_slots(probe) or []
    if len(slots) != len(set(slots)):
        raise ServiceError(_("Seat codes in the layout must be unique"), code="invalid_layout")


def layout_capacity(obj: SportObject) -> int:
    """Capacity = number of seats in the layout; for cards it is set by number."""
    slots = layout_slots(obj)
    return len(slots) if slots else obj.capacity


def teams_layout(teams_count: int, team_size: int) -> list[dict]:
    """SP21: teams T1..Tn of equal size, as the section defines them."""
    return [{"code": f"T{i}", "size": int(team_size)} for i in range(1, int(teams_count) + 1)]


def section_has_teams(section: Section) -> bool:
    return (section.sport_object.layout_template == LayoutTemplate.TEAMS and bool(section.teams_count)
            and bool(section.team_size))


def section_layout(section: Section) -> dict:
    """SP21: the object's layout with the section's teams (field with teams); other templates - the object's layout."""
    obj = section.sport_object
    layout = dict(obj.layout or {})
    if section_has_teams(section):
        layout["teams"] = teams_layout(section.teams_count, section.team_size)
    return layout


def section_capacity(section: Section) -> int:
    if section_has_teams(section):
        return int(section.teams_count) * int(section.team_size)  # SP21
    base = layout_capacity(section.sport_object)
    if section.capacity_override:
        return min(section.capacity_override, base) if layout_slots(section.sport_object) else section.capacity_override
    return base


def session_layout(session: Session) -> dict:
    """SP20: the session's own layout, or the section's one (SP21)."""
    if session.layout is not None:
        return session.layout
    return section_layout(session.section)


def _session_probe(session: Session) -> SportObject:
    obj = session.section.sport_object
    return SportObject(layout_template=obj.layout_template, layout=session_layout(session), capacity=session.capacity)


def locker_codes(capacity: int) -> list[str]:
    """Cards: numbered lockers "1".."capacity" - the person may pick one, it is stored as the seat code."""
    return [str(i) for i in range(1, int(capacity or 0) + 1)]


def session_slots(session: Session) -> list[str] | None:
    if session.section.sport_object.layout_template == LayoutTemplate.CARDS:
        return locker_codes(session.capacity) or None
    return layout_slots(_session_probe(session))


def session_team_codes(session: Session) -> list[str]:
    return team_codes(_session_probe(session))


def team_of(session: Session, seat_code: str) -> str | None:
    """Team code of a team seat code ("A-3" -> "A"); None outside the teams template."""
    if not seat_code:
        return None
    for code in session_team_codes(session):
        if seat_code.startswith(f"{code}-"):
            return code
    return None


def active_count(session) -> int:
    return session.bookings.filter(status__in=ACTIVE_STATUSES).count()


def taken_seats(session) -> list[str]:
    return list(session.bookings.filter(status__in=ACTIVE_STATUSES).exclude(seat_code="").values_list("seat_code", flat=True))


def _resolve_seat(session: Session, seat_code: str) -> str:
    slots = session_slots(session)
    if not slots:
        return ""
    taken = set(taken_seats(session))
    seat_code = (seat_code or "").strip()
    teams = session_team_codes(session)
    if seat_code and seat_code in teams:
        candidates = [s for s in slots if s.startswith(f"{seat_code}-")]
    elif seat_code:
        if seat_code not in slots:
            raise ServiceError(_("No such seat in the layout"), code="invalid_seat", params={"seat_code": seat_code})
        if seat_code in taken:
            raise ServiceError(_("This seat is already taken"), code="seat_taken", status_code=status.HTTP_409_CONFLICT,
                               params={"seat_code": seat_code})
        return seat_code
    elif teams:
        # Balance teams: pick the team with the most free slots.
        def free_in(t):
            return sum(1 for s in slots if s.startswith(f"{t}-") and s not in taken)

        best = max(teams, key=free_in)
        candidates = [s for s in slots if s.startswith(f"{best}-")]
    else:
        candidates = slots
    for s in candidates:
        if s not in taken:
            return s
    raise ServiceError(_("No free seats left in the chosen place"), code="seat_taken", status_code=status.HTTP_409_CONFLICT)


# ---------------------------------------------------------------- person context (SP1, SP2, SP4..SP7, SP14)


def _closed_error():
    return RuleViolation("SP9", _("Booking for this session is closed: it has already started"), params={"code": "closed"})


@dataclass
class PersonContext:
    """Everything needed to check a person against sessions, loaded once (no queries per session)."""

    user: User
    camp_id: int | None = None
    shift: str | None = None
    presence: list = field(default_factory=list)  # inclusive [(from, to)]
    work: list = field(default_factory=list)  # half-open [(from, to)) work days
    own: list = field(default_factory=list)  # [(booking_id, session_id, starts, ends)]
    warning_minutes: int = 60
    noshow_blocked: bool = False
    noshow_params: dict = field(default_factory=dict)

    @classmethod
    def load(cls, user: User, exclude_booking_ids=()) -> PersonContext:
        from apps.camps.models import Camp
        from apps.housing.models import GuestBookingStatus, Stay, StayStatus

        ctx = cls(user=user, camp_id=user_camp_id(user))
        if user.employee_id:
            emp = user.employee
            ctx.shift = emp.shift
            if emp.is_active:
                stays = Stay.objects.filter(employee=emp).exclude(status=StayStatus.CANCELLED).values_list("date_from", "date_to")
                ctx.presence = [(a, b) for a, b in stays]
                ctx.work = [(a, b) for a, b in stays]
        elif user.guest_booking_id:
            gb = user.guest_booking
            if gb.status != GuestBookingStatus.CANCELLED:
                ctx.presence = [(gb.date_from, gb.date_to)]
        now = timezone.now()
        own = (
            Booking.objects.filter(user=user, status__in=ACTIVE_STATUSES, session__ends_at__gte=now - timedelta(days=1))
            .exclude(pk__in=list(exclude_booking_ids))
            .values_list("pk", "session_id", "session__starts_at", "session__ends_at")
        )
        ctx.own = list(own)
        camp = Camp.objects.filter(pk=ctx.camp_id).first() if ctx.camp_id else None
        if camp:
            ctx.warning_minutes = camp.shift_warning_minutes
            if camp.noshow_block_count:
                since = now - timedelta(days=camp.noshow_block_days)
                n = Booking.objects.filter(
                    user=user, attendance=Attendance.NO_SHOW, session__starts_at__gte=since,
                    session__section__sport_object__camp_id=camp.pk,
                ).count()
                if n >= camp.noshow_block_count:
                    ctx.noshow_blocked = True
                    ctx.noshow_params = {"no_shows": n, "limit": camp.noshow_block_count, "days": camp.noshow_block_days}
        return ctx

    def is_present(self, d: date) -> bool:
        return any(a <= d <= b for a, b in self.presence)

    def shift_intervals(self, around: date) -> list[tuple[datetime, datetime]]:
        if not self.shift or self.shift not in SHIFT_HOURS:
            return []
        s, e = SHIFT_HOURS[self.shift]
        result = []
        for offset in (-1, 0, 1):
            d = around + timedelta(days=offset)
            if any(a <= d < b for a, b in self.work):
                end_day = d if e > s else d + timedelta(days=1)
                result.append((at(d, s), at(end_day, e)))
        return result

    def check(self, session: Session, *, booked_count: int, now: datetime | None = None, admin: bool = False,
              ignore_time: bool = False):
        """Return (violation | None, warning dict | None) for booking `session`."""
        now = now or timezone.now()
        camp_id = session.section.sport_object.camp_id
        if self.camp_id != camp_id:
            return RuleViolation("SP1", _("This session belongs to another camp")), None
        if session.is_cancelled or not session.section.is_active:
            return RuleViolation("cancelled", _("This session is cancelled")), None
        if not ignore_time and session.starts_at <= now and not admin:
            return _closed_error(), None
        if self.noshow_blocked:
            return RuleViolation("SP14", _("Booking is blocked because of missed sessions"), params=self.noshow_params), None
        day = local_date(session.starts_at)
        if not self.is_present(day):
            return RuleViolation("SP2", _("You can book only on the days of your stay at the camp"),
                                 params={"date": day.isoformat()}), None
        if any(sid == session.pk for _bid, sid, _s, _e in self.own):
            return RuleViolation("SP4", _("You are already booked for this session")), None
        shifts = self.shift_intervals(day)
        for s, e in shifts:
            if session.starts_at < e and session.ends_at > s:
                return RuleViolation("SP5", _("The session overlaps with your work shift"),
                                     params={"shift_start": s.isoformat(), "shift_end": e.isoformat()}), None
        for _bid, sid, s, e in self.own:
            if session.starts_at < e and session.ends_at > s:
                return RuleViolation("SP6", _("The session overlaps with another of your bookings"), params={"session": sid}), None
        if booked_count >= session.capacity:
            return RuleViolation("SP3", _("No free places left"), params={"capacity": session.capacity}), None
        return None, self.warning_for(session, shifts)

    def warning_for(self, session: Session, shifts=None):
        if shifts is None:
            shifts = self.shift_intervals(local_date(session.starts_at))
        limit = timedelta(minutes=self.warning_minutes)
        for s, e in shifts:
            gap = s - session.ends_at if s >= session.ends_at else session.starts_at - e
            if timedelta(0) <= gap < limit:
                minutes = int(gap.total_seconds() // 60)
                return {
                    "rule_code": "SP7",
                    "text": _("Less than %(limit)s minutes between the session and your shift: you may not make it in time")
                    % {"limit": self.warning_minutes},
                    "params": {"gap_minutes": minutes, "limit": self.warning_minutes},
                }
        return None


# ---------------------------------------------------------------- session generation


def generate_sessions(section: Section, weeks: int = DEFAULT_WEEKS, start_date: date | None = None, actor=None) -> int:
    """Create sessions from schedule templates for `weeks` weeks from `start_date`. Idempotent."""
    if weeks < 1 or weeks > 52:
        raise ServiceError(_("Weeks must be between 1 and 52"), code="invalid")
    if not section.is_active:
        return 0
    start_date = start_date or today()
    end_date = start_date + timedelta(days=7 * weeks)
    capacity = section_capacity(section)
    templates = list(section.schedule.all())
    lo, hi = day_bounds(start_date, end_date)
    existing = set(Session.objects.filter(section=section, starts_at__gte=lo, starts_at__lt=hi).values_list("starts_at", flat=True))
    new = []
    d = start_date
    while d < end_date:
        for t in templates:
            if t.weekday != d.weekday():
                continue
            starts = at(d, t.start)
            ends = at(d if t.end > t.start else d + timedelta(days=1), t.end)
            if starts in existing:
                continue
            existing.add(starts)
            new.append(Session(section=section, template=t, starts_at=starts, ends_at=ends, capacity=capacity))
        d += timedelta(days=1)
    with transaction.atomic():
        Session.objects.bulk_create(new, ignore_conflicts=True)
        if new:
            log_action(actor, "sessions.generate", section, after={"created": len(new), "from": start_date, "weeks": weeks},
                       camp=section.sport_object.camp_id)
    return len(new)


def seed_hook() -> None:
    """Generate demo sessions around the materials date (no hardcoded dates).

    Start = earlier of today and the earliest confirmed stay; end = later of today and the latest arrival + 4 weeks.
    """
    from django.db.models import Max, Min

    from apps.housing.models import Stay, StayStatus

    agg = Stay.objects.filter(status=StayStatus.CONFIRMED).aggregate(first=Min("date_from"), last=Max("date_from"))
    now_day = today()
    start = min(filter(None, [now_day, agg["first"]]))
    end = max(filter(None, [now_day, agg["last"]])) + timedelta(days=7 * DEFAULT_WEEKS)
    weeks = max(1, math.ceil((end - start).days / 7))
    for section in Section.objects.filter(is_active=True).select_related("sport_object"):
        generate_sessions(section, weeks=min(weeks, 52), start_date=start)


# ---------------------------------------------------------------- CRUD with audit


def _camp_of(instance):
    if isinstance(instance, SportObject):
        return instance.camp_id
    if isinstance(instance, Section):
        return instance.sport_object.camp_id
    if isinstance(instance, ScheduleTemplate):
        return instance.section.sport_object.camp_id
    return None


def _ensure_admin_for(actor, instance):
    camp_id = _camp_of(instance)
    if not is_sport_admin(actor) or (camp_id is not None and not can_admin_camp(actor, camp_id)):
        raise ServiceError(_("You cannot manage sport data of this camp"), code="forbidden", status_code=status.HTTP_403_FORBIDDEN)


def has_future_bookings(**session_filter) -> bool:
    return Booking.objects.filter(
        status__in=ACTIVE_STATUSES, session__starts_at__gt=timezone.now(), **{f"session__{k}": v for k, v in session_filter.items()}
    ).exists()


def _sync_future_capacity(section_qs, actor, reason: str):
    """After capacity/layout change: future sessions take the new capacity. Bookings are kept (SP15)."""
    now = timezone.now()
    for section in section_qs.select_related("sport_object"):
        cap = section_capacity(section)
        # Sessions with their own layout (SP20) keep their capacity.
        n = (Session.objects.filter(section=section, starts_at__gt=now, layout__isnull=True).exclude(capacity=cap)
             .update(capacity=cap))
        if n:
            log_action(actor, "sessions.capacity_sync", section, after={"capacity": cap, "sessions": n}, reason=reason,
                       camp=section.sport_object.camp_id)


def _check_section_teams(instance: Section, data: dict, creating: bool) -> None:
    """SP21: a section on a field with teams sets teams x players; it fits the field and keeps booked places."""
    obj = data.get("sport_object") or (instance.sport_object if instance.sport_object_id else None)
    if obj is None or obj.layout_template != LayoutTemplate.TEAMS:
        data["teams_count"] = data["team_size"] = None
        return
    n = data.get("teams_count", instance.teams_count)
    size = data.get("team_size", instance.team_size)
    if not n or not size:
        raise RuleViolation("SP21", _("Set the number of teams and players in a team"), params={"field": "teams"})
    n, size = int(n), int(size)
    if not 1 <= n <= MAX_TEAMS or not 1 <= size <= MAX_TEAM_SIZE:
        raise RuleViolation("SP21", _("Teams: from 1 to %(teams)s, players in a team: from 1 to %(size)s")
                            % {"teams": MAX_TEAMS, "size": MAX_TEAM_SIZE}, params={"max_teams": MAX_TEAMS, "max_size": MAX_TEAM_SIZE})
    if n * size > obj.capacity:
        raise RuleViolation("SP21", _("%(teams)s teams of %(size)s players (%(total)s) do not fit the field: %(capacity)s places")
                            % {"teams": n, "size": size, "total": n * size, "capacity": obj.capacity},
                            params={"total": n * size, "capacity": obj.capacity})
    if creating:
        return
    slots = {f"T{i}-{p}" for i in range(1, n + 1) for p in range(1, size + 1)}
    lost = sorted(set(Booking.objects.filter(
        status__in=ACTIVE_STATUSES, session__section=instance, session__starts_at__gt=timezone.now(),
        session__layout__isnull=True,
    ).exclude(seat_code="").values_list("seat_code", flat=True)) - slots)
    if lost:
        raise RuleViolation("SP21", _("Somebody is booked on a place you remove: %(seats)s") % {"seats": ", ".join(lost)},
                            params={"seats": lost})


@transaction.atomic
def save_entity(actor, model, data: dict, instance=None):
    """Create or update a sport directory entity (object, type, section, template) with audit and rule checks."""
    data = dict(data)
    creating = instance is None
    if creating:
        instance = model()
    before = None if creating else snapshot(instance)

    if model is SportObject:
        template = data.get("layout_template", instance.layout_template)
        layout = data.get("layout", instance.layout)
        if template == LayoutTemplate.TEAMS and isinstance(layout, dict):
            # SP21: the object is only the field; teams come from its sections.
            layout = data["layout"] = {k: v for k, v in layout.items() if k != "teams"}
        validate_layout(template, layout)
        layout_changed = not creating and (template != instance.layout_template or layout != instance.layout)
        if layout_changed and has_future_bookings(section__sport_object=instance):
            raise RuleViolation("SP16", _("The layout can be changed only while nobody is booked for future sessions"))
    if model is Section:
        _check_section_teams(instance, data, creating)
    if model is ScheduleTemplate:
        weekday = data.get("weekday", instance.weekday)
        if weekday is None or not 0 <= int(weekday) <= 6:
            raise ServiceError(_("Weekday must be 0 (Monday) .. 6 (Sunday)"), code="invalid")
        if data.get("start", instance.start) == data.get("end", instance.end):
            raise ServiceError(_("Start and end must differ"), code="invalid")

    if not creating:
        _ensure_admin_for(actor, instance)  # current camp
    for k, v in data.items():
        setattr(instance, k, v)
    _ensure_admin_for(actor, instance)  # target camp
    if model is SportObject:
        slots = layout_slots(instance)
        if slots:
            instance.capacity = len(slots)
        if not instance.capacity or instance.capacity < 1:
            raise ServiceError(_("Capacity must be positive"), code="invalid")
        if instance.pk and instance.layout_template == LayoutTemplate.TEAMS:
            need = max((s.teams_count * s.team_size for s in Section.objects.filter(
                sport_object=instance, teams_count__isnull=False, team_size__isnull=False)), default=0)
            if need > instance.capacity:
                raise RuleViolation("SP21", _("A section of this field has %(total)s players: the field cannot have fewer places")
                                    % {"total": need}, params={"total": need, "capacity": instance.capacity})
    instance.save()
    log_action(actor, f"{model._meta.model_name}.{'create' if creating else 'update'}", instance, before=before,
               after=snapshot(instance), camp=_camp_of(instance))

    if not creating:
        if model is SportObject:
            _sync_future_capacity(Section.objects.filter(sport_object=instance), actor, "")
        elif model is Section:
            _sync_future_capacity(Section.objects.filter(pk=instance.pk), actor, "")
    return instance


@transaction.atomic
def delete_entity(actor, instance, reason: str = ""):
    from django.db.models import ProtectedError

    _ensure_admin_for(actor, instance)
    before = snapshot(instance)
    camp_id = _camp_of(instance)
    label = f"{instance._meta.model_name}.delete"
    pk = instance.pk
    if isinstance(instance, ScheduleTemplate):
        # Future sessions without any bookings disappear with the template; booked ones stay.
        Session.objects.filter(template=instance, starts_at__gt=timezone.now(), bookings__isnull=True).delete()
    try:
        with transaction.atomic():
            instance.delete()
    except ProtectedError:
        raise ServiceError(_("The object is in use and cannot be deleted"), code="in_use", status_code=status.HTTP_409_CONFLICT)
    log_action(actor, label, object_type=instance._meta.label_lower, object_id=pk, before=before, reason=reason, camp=camp_id)


# ---------------------------------------------------------------- session changes (SP15)


def _session_label(session: Session) -> dict:
    return {
        "session_id": session.pk,
        "name": str(session.section),
        "object": session.section.sport_object.name,
        "starts_at": session.starts_at.isoformat(),
        "ends_at": session.ends_at.isoformat(),
    }


def _lock_session(session_id) -> Session:
    try:
        return (
            Session.objects.select_for_update(of=("self",))
            .select_related("section__sport_object", "section__activity_type", "section__instructor")
            .get(pk=session_id)
        )
    except Session.DoesNotExist:
        raise ServiceError(_("Session not found"), code="not_found", status_code=status.HTTP_404_NOT_FOUND)


@transaction.atomic
def update_session(session_id, actor, *, capacity=None, starts_at=None, ends_at=None, reason: str = ""):
    """SP15: bookings are kept; returns (session, affected bookings). Over-limit bookings are blocked by SP3."""
    session = _lock_session(session_id)
    camp_id = session.section.sport_object.camp_id
    if not can_admin_camp(actor, camp_id):
        raise ServiceError(_("You cannot manage sport data of this camp"), code="forbidden", status_code=status.HTTP_403_FORBIDDEN)
    before = snapshot(session, ["capacity", "starts_at", "ends_at", "version"])
    active = list(session.bookings.filter(status__in=ACTIVE_STATUSES).select_related("user").order_by("created_at", "pk"))
    affected: dict[int, Booking] = {}
    if capacity is not None and capacity != session.capacity:
        if capacity < 1:
            raise ServiceError(_("Capacity must be positive"), code="invalid")
        slots = None if session.section.sport_object.layout_template == LayoutTemplate.CARDS else session_slots(session)
        if slots and capacity > len(slots):
            raise ServiceError(_("Capacity cannot exceed the number of seats in the layout"), code="invalid",
                               params={"seats": len(slots)})
        session.capacity = capacity
        for b in active[capacity:]:
            affected[b.pk] = b
    time_changed = False
    new_start = starts_at or session.starts_at
    new_end = ends_at or session.ends_at
    if (starts_at and starts_at != session.starts_at) or (ends_at and ends_at != session.ends_at):
        if new_end <= new_start:
            raise ServiceError(_("End must be after start"), code="invalid")
        session.starts_at, session.ends_at = new_start, new_end
        time_changed = True
        for b in active:
            affected[b.pk] = b
    session.version += 1
    session.save()
    log_action(actor, "session.update", session, before=before, after=snapshot(session, ["capacity", "starts_at", "ends_at", "version"]),
               reason=reason, camp=camp_id)
    if time_changed and active:
        payload = {"title_key": "notifications:kinds.session_changed", **_session_label(session),
                   "text": _("Session time changed: %(name)s") % {"name": str(session.section)}}
        notify([b.user for b in active], NotificationKind.SESSION_CHANGED, payload)
    return session, list(affected.values())


@transaction.atomic
def cancel_session(session_id, actor, reason: str):
    session = _lock_session(session_id)
    camp_id = session.section.sport_object.camp_id
    if not can_admin_camp(actor, camp_id):
        raise ServiceError(_("You cannot manage sport data of this camp"), code="forbidden", status_code=status.HTTP_403_FORBIDDEN)
    if not reason:
        raise ServiceError(_("A reason is required"), code="reason_required")
    if session.is_cancelled:
        return session
    session.is_cancelled = True
    session.save(update_fields=["is_cancelled"])
    now = timezone.now()
    users = []
    for b in session.bookings.filter(status__in=ACTIVE_STATUSES).select_related("user"):
        b.status, b.cancelled_at, b.cancel_reason = BookingStatus.CANCELLED, now, reason[:255]
        b.save(update_fields=["status", "cancelled_at", "cancel_reason"])
        users.append(b.user)
    log_action(actor, "session.cancel", session, before={"is_cancelled": False}, after={"is_cancelled": True, "bookings": len(users)},
               reason=reason, camp=camp_id)
    if users:
        payload = {"title_key": "notifications:kinds.session_cancelled", **_session_label(session), "reason": reason,
                   "text": _("Session cancelled: %(name)s") % {"name": str(session.section)}}
        notify(users, NotificationKind.SESSION_CANCELLED, payload)
    return session


# ---------------------------------------------------------------- per-session layout (SP20) and team names (SP19)

TEAM_NAME_MAX = 30


def can_staff_session(actor, session: Session) -> bool:
    """Instructor of the section or sport admin of the camp."""
    return can_admin_camp(actor, session.section.sport_object.camp_id) or session.section.instructor_id == actor.pk


def _ensure_staff(actor, session: Session):
    if not can_staff_session(actor, session):
        raise ServiceError(_("Session not found"), code="not_found", status_code=status.HTTP_404_NOT_FOUND)


def clean_team_name(name) -> str:
    """SP19: required, whitespace collapsed, at most TEAM_NAME_MAX characters."""
    name = " ".join(str(name or "").split())
    if not name:
        raise RuleViolation("SP19", _("Name the team: you are the first player in it"), params={"code": "team_name_required"})
    if len(name) > TEAM_NAME_MAX:
        raise RuleViolation("SP19", _("The team name is too long: at most %(max)s characters") % {"max": TEAM_NAME_MAX},
                            params={"code": "team_name_too_long", "max": TEAM_NAME_MAX})
    return name


def team_is_empty(session: Session, team: str) -> bool:
    return not any(s.startswith(f"{team}-") for s in taken_seats(session))


def _set_team_names(session: Session, names: dict, actor, action: str, reason: str = ""):
    before = dict(session.team_names or {})
    if names == before:
        return
    session.team_names = names
    session.save(update_fields=["team_names"])
    log_action(actor, action, session, before={"team_names": before}, after={"team_names": names}, reason=reason,
               camp=session.section.sport_object.camp_id)


@transaction.atomic
def rename_team(session_id, actor, team: str, name: str) -> Session:
    """SP19: the instructor or a sport admin renames a team that has players."""
    session = _lock_session(session_id)
    _ensure_staff(actor, session)
    team = str(team or "")
    if team not in session_team_codes(session):
        raise ServiceError(_("No such team in the layout"), code="invalid_team", params={"team": team})
    if team_is_empty(session, team):
        raise RuleViolation("SP19", _("An empty team has no name: the first player names it"), params={"team": team})
    name = clean_team_name(name)
    _set_team_names(session, {**(session.team_names or {}), team: name}, actor, "session.team_rename")
    return session


@transaction.atomic
def set_session_layout(session_id, actor, *, layout=None, capacity=None, dry_run: bool = False, reason: str = ""):
    """SP20: change the layout of one session. Returns (session, check). With dry_run nothing is saved.

    Capacity = number of places in the new layout (cards: the given number). A place with a booking cannot be removed
    and there cannot be fewer places than bookings.
    """
    session = _lock_session(session_id)
    _ensure_staff(actor, session)
    if session.is_cancelled:
        raise RuleViolation("cancelled", _("This session is cancelled"))
    if session.ends_at <= timezone.now():
        raise RuleViolation("SP20", _("The session is over: its layout cannot be changed"), params={"code": "closed"})
    obj = session.section.sport_object
    template = obj.layout_template
    booked = list(session.bookings.filter(status__in=ACTIVE_STATUSES).values_list("seat_code", flat=True))
    params = {"booked": len(booked)}
    if template == LayoutTemplate.CARDS:
        if capacity is None or int(capacity) < 1:
            raise ServiceError(_("Capacity must be positive"), code="invalid")
        new_layout, new_capacity, seats = None, int(capacity), int(capacity)
        lockers = set(locker_codes(new_capacity))
        removed = sorted({s for s in booked if s and s not in lockers}, key=lambda s: (len(s), s))
        if removed:
            raise RuleViolation("SP20", _("Somebody is booked on a place you remove: %(seats)s") % {"seats": ", ".join(removed)},
                                params={**params, "seats": removed})
    else:
        if not isinstance(layout, dict):
            raise ServiceError(_("Layout must be an object"), code="invalid_layout")
        validate_layout(template, layout)
        slots = layout_slots(SportObject(layout_template=template, layout=layout)) or []
        if not slots:
            raise ServiceError(_("The layout must have at least one place"), code="invalid_layout")
        removed = sorted({s for s in booked if s and s not in slots})
        if removed:
            raise RuleViolation("SP20", _("Somebody is booked on a place you remove: %(seats)s") % {"seats": ", ".join(removed)},
                                params={**params, "seats": removed})
        new_layout = None if layout == section_layout(session.section) else layout
        new_capacity = seats = len(slots)
    if new_capacity < len(booked):
        raise RuleViolation("SP20", _("There cannot be fewer places (%(capacity)s) than bookings (%(booked)s)")
                            % {"capacity": new_capacity, "booked": len(booked)}, params={**params, "capacity": new_capacity})
    check = {"capacity": new_capacity, "booked": len(booked), "seats": seats}
    if dry_run:
        return session, check
    fields = ["layout", "capacity", "team_names", "version"]
    before = snapshot(session, fields)
    session.layout = new_layout
    session.capacity = new_capacity
    codes = set(session_team_codes(session))
    session.team_names = {k: v for k, v in (session.team_names or {}).items() if k in codes}
    session.version += 1
    session.save(update_fields=fields)
    log_action(actor, "session.layout", session, before=before, after=snapshot(session, fields), reason=reason,
               camp=obj.camp_id)
    return session, check


# ---------------------------------------------------------------- booking (SP1..SP7, SP9, SP14)


def _lock_user(user) -> User:
    return User.objects.select_for_update(of=("self",)).select_related("employee", "guest_booking").get(pk=user.pk)


def book(user, session_id, seat_code: str = "", *, actor=None, reason: str = "", offline: bool = False,
         client_id: str = "", created_at: datetime | None = None, team_name: str = "") -> Booking:
    """Book `user` on a session. Capacity is checked under a row lock on the session (SP3).

    SP19: joining an empty team requires `team_name`; it is stored in the same transaction.
    """
    actor = actor or user
    on_behalf = actor.pk != user.pk
    if on_behalf and not is_sport_admin(actor):
        raise ServiceError(_("Only a sport administrator can book other people"), code="forbidden",
                           status_code=status.HTTP_403_FORBIDDEN)
    now = timezone.now()
    with transaction.atomic():
        user = _lock_user(user)  # serializes one person's bookings (SP4, SP6)
        session = _lock_session(session_id)  # serializes the seats of one session (SP3)
        if on_behalf and not can_admin_camp(actor, session.section.sport_object.camp_id):
            raise ServiceError(_("You cannot manage sport data of this camp"), code="forbidden",
                               status_code=status.HTTP_403_FORBIDDEN)
        reference = now
        if offline and created_at:
            reference = min(max(created_at, now - OFFLINE_MAX_AGE), now)
        late = session.starts_at <= reference
        if late and on_behalf and not reason:
            raise ServiceError(_("A reason is required to book after the session has started"), code="reason_required")
        if offline and session.ends_at <= now:
            raise _closed_error()
        ctx = PersonContext.load(user)
        count = session.bookings.filter(status__in=ACTIVE_STATUSES).count()
        violation, warning = ctx.check(session, booked_count=count, now=reference, admin=on_behalf)
        if violation:
            raise violation
        seat = _resolve_seat(session, seat_code)
        team = team_of(session, seat)
        new_team_name = clean_team_name(team_name) if team and team_is_empty(session, team) else None
        try:
            with transaction.atomic():
                booking = Booking.objects.create(
                    session=session, user=user, seat_code=seat, status=BookingStatus.BOOKED, created_offline=offline,
                    client_id=client_id or "", warning=(warning or {}).get("text", "")[:255],
                )
        except IntegrityError:
            # DB constraints are the last line of defence (SP4 / seat uniqueness).
            raise RuleViolation("SP4", _("You are already booked for this session"))
        Interest.objects.filter(session=session, user=user).delete()
        log_action(actor, "booking.create", booking, after=snapshot(booking), reason=reason,
                   camp=session.section.sport_object.camp_id)
        if new_team_name:
            _set_team_names(session, {**(session.team_names or {}), team: new_team_name}, actor, "session.team_name")
    booking.warning_data = warning
    return booking


# ---------------------------------------------------------------- cancellation (SP8, SP9, SP11)


def _notify_seat_freed(session: Session):
    interests = list(session.interests.select_related("user__employee", "user__guest_booking"))
    rooms = room_codes_for([i.user for i in interests], local_date(session.starts_at))
    interested = [{"full_name": person_name(i.user), "room_code": rooms.get(i.user_id, "")} for i in interests]
    recipients = sport_admins_for_camp(session.section.sport_object.camp_id)
    if session.section.instructor_id and session.section.instructor not in recipients:
        recipients.append(session.section.instructor)
    if not recipients:
        return
    lines = "\n".join(f"{p['full_name']} {p['room_code']}".strip() for p in interested)
    payload = {
        "title_key": "notifications:kinds.seat_freed",
        **_session_label(session),
        "count": len(interested),
        "interested": interested,
        "text": _("A place became free: %(name)s. Interested: %(count)s") % {"name": str(session.section), "count": len(interested)}
        + (f"\n{lines}" if lines else ""),
    }
    notify(recipients, NotificationKind.SEAT_FREED, payload)


def _do_cancel(booking: Booking, session: Session, actor, reason: str, action: str, now) -> Booking:
    """Cancel one active booking; session row must be locked. Triggers SP11."""
    was_full = session.bookings.filter(status__in=ACTIVE_STATUSES).count() >= session.capacity
    before = snapshot(booking, ["status", "cancel_reason"])
    booking.status = BookingStatus.CANCELLED
    booking.cancelled_at = now
    booking.cancel_reason = (reason or "")[:255]
    booking.save(update_fields=["status", "cancelled_at", "cancel_reason"])
    log_action(actor, action, booking, before=before, after=snapshot(booking, ["status", "cancel_reason"]), reason=reason,
               camp=session.section.sport_object.camp_id)
    team = team_of(session, booking.seat_code)
    names = session.team_names or {}
    if team and team in names and team_is_empty(session, team):  # SP19: an empty team loses its name
        _set_team_names(session, {k: v for k, v in names.items() if k != team}, actor, "session.team_name_clear", reason="SP19")
    if was_full and session.starts_at > now and not session.is_cancelled:
        _notify_seat_freed(session)
    return booking


def cancel_booking(booking_id, actor, reason: str = "") -> Booking:
    """SP8: the person cancels before the window. SP9: a sport admin cancels at any time, reason mandatory after the window."""
    now = timezone.now()
    with transaction.atomic():
        try:
            booking = Booking.objects.select_for_update(of=("self",)).get(pk=booking_id)
        except Booking.DoesNotExist:
            raise ServiceError(_("Booking not found"), code="not_found", status_code=status.HTTP_404_NOT_FOUND)
        session = _lock_session(booking.session_id)
        camp_id = session.section.sport_object.camp_id
        admin = can_admin_camp(actor, camp_id)
        owner = booking.user_id == actor.pk
        if not owner and not admin:
            raise ServiceError(_("Booking not found"), code="not_found", status_code=status.HTTP_404_NOT_FOUND)
        if booking.status not in ACTIVE_STATUSES:
            raise ServiceError(_("The booking is not active"), code="not_active")
        window = session.section.effective_cancel_window
        deadline = session.starts_at - timedelta(minutes=window)
        after_window = now > deadline
        if after_window and not admin:
            raise RuleViolation("SP8", _("Cancellation is possible no later than %(minutes)s minutes before the start")
                                % {"minutes": window}, params={"minutes": window, "deadline": deadline.isoformat()})
        if admin and (after_window or not owner) and not reason:
            raise ServiceError(_("A reason is required"), code="reason_required")
        action = "booking.cancel_admin" if admin and (after_window or not owner) else "booking.cancel"
        return _do_cancel(booking, session, actor, reason, action, now)


# ---------------------------------------------------------------- interests (SP10)


@transaction.atomic
def add_interest(user, session_id) -> Interest:
    session = _lock_session(session_id)
    if session.section.sport_object.camp_id != user_camp_id(user):
        raise RuleViolation("SP1", _("This session belongs to another camp"))
    if session.starts_at <= timezone.now() or session.is_cancelled:
        raise _closed_error()
    if session.bookings.filter(status__in=ACTIVE_STATUSES).count() < session.capacity:
        raise ServiceError(_("There are free places: book the session instead"), code="seats_available")
    if Booking.objects.filter(session=session, user=user, status__in=ACTIVE_STATUSES).exists():
        raise RuleViolation("SP4", _("You are already booked for this session"))
    interest, created = Interest.objects.get_or_create(session=session, user=user)
    if created:
        log_action(user, "interest.create", interest, after=snapshot(interest), camp=session.section.sport_object.camp_id)
    return interest


@transaction.atomic
def remove_interest(user, session_id) -> None:
    for interest in Interest.objects.filter(session_id=session_id, user=user):
        log_action(user, "interest.delete", interest, before=snapshot(interest))
        interest.delete()


# ---------------------------------------------------------------- recurring booking (SP17)


def stay_end_for(user, from_day: date) -> date | None:
    """Last day of the stay that covers `from_day` or the next one."""
    ctx = PersonContext.load(user)
    candidates = sorted((a, b) for a, b in ctx.presence if b >= from_day)
    return candidates[0][1] if candidates else None


def book_recurring(user, section_id, weekdays, until: date | None = None, template_id=None, team_name: str = "") -> dict:
    """SP17: each session is checked separately; failures are returned as a list."""
    try:
        section = Section.objects.select_related("sport_object").get(pk=section_id)
    except Section.DoesNotExist:
        raise ServiceError(_("Section not found"), code="not_found", status_code=status.HTTP_404_NOT_FOUND)
    if section.sport_object.camp_id != user_camp_id(user):
        raise RuleViolation("SP1", _("This session belongs to another camp"))
    weekdays = {int(w) for w in weekdays or []}
    if not weekdays or not all(0 <= w <= 6 for w in weekdays):
        raise ServiceError(_("Weekdays must be 0 (Monday) .. 6 (Sunday)"), code="invalid")
    start_day = today()
    if until is None:
        until = stay_end_for(user, start_day)
        if until is None:
            raise RuleViolation("SP2", _("You can book only on the days of your stay at the camp"))
    lo, hi = day_bounds(start_day, until)
    sessions = Session.objects.filter(section=section, is_cancelled=False, starts_at__gte=max(lo, timezone.now()), starts_at__lt=hi)
    if template_id:
        sessions = sessions.filter(template_id=template_id)
    created, failed = [], []
    for s in sessions.order_by("starts_at"):
        if local_date(s.starts_at).weekday() not in weekdays:
            continue
        try:
            created.append(book(user, s.pk, team_name=team_name))
        except RuleViolation as e:
            failed.append({"session_id": s.pk, "starts_at": s.starts_at, "rule_code": e.rule_code, "text": e.message})
        except ServiceError as e:
            failed.append({"session_id": s.pk, "starts_at": s.starts_at, "rule_code": e.code, "text": e.message})
    return {"created": created, "failed": failed}


# ---------------------------------------------------------------- offline sync (SP18)


def sync_offline(user, items) -> list[dict]:
    """SP18: offline bookings arrive as pending and are confirmed or rejected by the same rules. Idempotent by client_id."""
    results = []
    for item in items:
        client_id = str(item.get("client_id") or "")[:64]
        if not client_id:
            results.append({"client_id": "", "status": BookingStatus.REJECTED, "rule_code": "invalid", "text": _("client_id is required")})
            continue
        existing = Booking.objects.filter(user=user, client_id=client_id).first()
        if existing:
            results.append(_sync_result(existing))
            continue
        session_id = item.get("session")
        try:
            booking = book(user, session_id, item.get("seat_code") or "", offline=True, client_id=client_id,
                           created_at=item.get("created_at"), team_name=item.get("team_name") or "")
            results.append(_sync_result(booking))
        except (RuleViolation, ServiceError) as e:
            code = getattr(e, "rule_code", None) or getattr(e, "code", "invalid")
            results.append(_reject_offline(user, session_id, client_id, code, e.message))
        except IntegrityError:
            existing = Booking.objects.filter(user=user, client_id=client_id).first()
            results.append(_sync_result(existing) if existing else
                           {"client_id": client_id, "status": BookingStatus.REJECTED, "rule_code": "conflict", "text": ""})
    return results


def _sync_result(booking: Booking) -> dict:
    res = {"client_id": booking.client_id, "status": booking.status, "booking": booking}
    if booking.status == BookingStatus.REJECTED:
        code, _sep, text = booking.cancel_reason.partition(": ")
        res.update({"rule_code": code, "text": text})
    return res


@transaction.atomic
def _reject_offline(user, session_id, client_id, code, text) -> dict:
    session = Session.objects.select_related("section__sport_object").filter(pk=session_id).first()
    booking = None
    if session is not None:
        booking = Booking.objects.create(session=session, user=user, status=BookingStatus.REJECTED, created_offline=True,
                                         client_id=client_id, cancel_reason=f"{code}: {text}"[:255])
        log_action(user, "booking.offline_reject", booking, after=snapshot(booking), reason=f"{code}: {text}",
                   camp=session.section.sport_object.camp_id)
    payload = {"title_key": "notifications:kinds.booking_rejected", "rule_code": code, "reason": text,
               "text": _("Your offline booking was rejected: %(reason)s") % {"reason": text}}
    if session is not None:
        payload.update(_session_label(session))
    notify(user, NotificationKind.BOOKING_REJECTED, payload)
    res = {"client_id": client_id, "status": BookingStatus.REJECTED, "rule_code": code, "text": text}
    if booking:
        res["booking"] = booking
    return res


# ---------------------------------------------------------------- automatic cancellation (SP12)


def _user_for_person(person):
    from apps.housing.models import GuestBooking
    from apps.staff.models import Employee

    if isinstance(person, User):
        return person
    if isinstance(person, Employee):
        return User.objects.filter(employee=person).first()
    if isinstance(person, GuestBooking):
        return User.objects.filter(guest_booking=person).first()
    return None


def _auto_cancel(user, actor, reason: str, only_conflicting: bool) -> list[Booking]:
    now = timezone.now()
    ids = list(
        Booking.objects.filter(user=user, status__in=ACTIVE_STATUSES, session__starts_at__gt=now)
        .order_by("session__starts_at").values_list("pk", "session_id")
    )
    cancelled = []
    for booking_id, session_id in ids:
        with transaction.atomic():
            session = _lock_session(session_id)
            booking = Booking.objects.select_for_update(of=("self",)).get(pk=booking_id)
            if booking.status not in ACTIVE_STATUSES:
                continue
            rule = "SP12"
            if only_conflicting:
                ctx = PersonContext.load(user, exclude_booking_ids=[booking.pk])
                # Re-check SP1, SP2, SP5, SP6 against the new data; capacity and time are not re-checked.
                violation, _w = ctx.check(session, booked_count=0, now=now, ignore_time=True)
                if violation is None or violation.rule_code not in ("SP1", "SP2", "SP5", "SP6", "cancelled"):
                    continue
                rule = violation.rule_code
            _do_cancel(booking, session, actor, f"{rule}: {reason}" if reason else rule, "booking.auto_cancel", now)
            cancelled.append(booking)
    if cancelled:
        items = [{**_session_label(b.session), "booking_id": b.pk} for b in cancelled]
        payload = {
            "title_key": "notifications:kinds.booking_auto_cancelled",
            "count": len(cancelled),
            "bookings": items,
            "reason": reason,
            "text": _("Your bookings were cancelled automatically (%(count)s): %(reason)s") % {"count": len(cancelled), "reason": reason},
        }
        notify(user, NotificationKind.BOOKING_AUTO_CANCELLED, payload)
    return cancelled


def cancel_conflicting_bookings(person, actor=None, reason: str = "") -> list[Booking]:
    """SP12: call after a shift or stay change. `person` is an Employee, GuestBooking or User."""
    user = _user_for_person(person)
    if user is None:
        return []
    user.refresh_from_db()
    return _auto_cancel(user, actor, reason, only_conflicting=True)


def cancel_all_future_bookings(user, actor=None, reason: str = "") -> list[Booking]:
    """SP12 / Q14: call on deactivation. `user` may also be an Employee or GuestBooking."""
    user = _user_for_person(user)
    if user is None:
        return []
    Interest.objects.filter(user=user, session__starts_at__gt=timezone.now()).delete()
    return _auto_cancel(user, actor, reason, only_conflicting=False)


# ---------------------------------------------------------------- attendance (SP13, SP14)


@transaction.atomic
def mark_attendance(session_id, actor, items, reason: str = "") -> list[Booking]:
    session = _lock_session(session_id)
    camp_id = session.section.sport_object.camp_id
    admin = can_admin_camp(actor, camp_id)
    instructor = session.section.instructor_id == actor.pk
    if not admin and not instructor:
        raise ServiceError(_("Session not found"), code="not_found", status_code=status.HTTP_404_NOT_FOUND)
    now = timezone.now()
    opens = session.starts_at - ATTENDANCE_OPENS_BEFORE
    closes = session.ends_at + ATTENDANCE_CLOSES_AFTER
    if now < opens:
        raise RuleViolation("SP13", _("Attendance can be marked from 15 minutes before the start"),
                            params={"opens": opens.isoformat()})
    late = now > closes
    if late and not admin:
        raise RuleViolation("SP13", _("The attendance window is closed; only the sport administrator can mark it now"),
                            params={"closes": closes.isoformat()})
    if late and not reason:
        raise ServiceError(_("A reason is required"), code="reason_required")
    valid = {Attendance.ATTENDED, Attendance.NO_SHOW, Attendance.UNKNOWN}
    by_id = {b.pk: b for b in session.bookings.select_for_update().filter(status=BookingStatus.BOOKED)}
    updated = []
    for item in items:
        value = item.get("attendance", "")
        booking = by_id.get(int(item.get("booking") or 0))
        if booking is None:
            raise ServiceError(_("Booking not found"), code="not_found", params={"booking": item.get("booking")})
        if value not in valid:
            raise ServiceError(_("Unknown attendance value"), code="invalid")
        if booking.attendance == value:
            continue
        before = {"attendance": booking.attendance}
        booking.attendance = value
        booking.save(update_fields=["attendance"])
        log_action(actor, "booking.attendance_late" if late else "booking.attendance", booking, before=before,
                   after={"attendance": value}, reason=reason, camp=camp_id)
        updated.append(booking)
    return updated


def noshow_count(user, camp_id, days: int) -> int:
    since = timezone.now() - timedelta(days=days)
    return Booking.objects.filter(user=user, attendance=Attendance.NO_SHOW, session__starts_at__gte=since,
                                  session__section__sport_object__camp_id=camp_id).count()


# ---------------------------------------------------------------- read models


def available_sessions(user, date_from: date | None = None, date_to: date | None = None) -> list[dict]:
    """Sessions of the person's camp with per-session check result (block / warning)."""
    camp_id = user_camp_id(user)
    if not camp_id:
        return []
    date_from = date_from or today()
    date_to = date_to or (date_from + timedelta(days=13))
    lo, hi = day_bounds(date_from, date_to)
    sessions = (
        Session.objects.filter(section__sport_object__camp_id=camp_id, section__is_active=True, is_cancelled=False,
                               starts_at__gte=lo, starts_at__lt=hi)
        .select_related("section__sport_object", "section__activity_type")
        .annotate(booked=Count("bookings", filter=Q(bookings__status__in=ACTIVE_STATUSES)))
        .order_by("starts_at")
    )
    mine = {b.session_id: b for b in Booking.objects.filter(user=user, status__in=ACTIVE_STATUSES, session__starts_at__gte=lo,
                                                            session__starts_at__lt=hi)}
    interested = set(Interest.objects.filter(user=user, session__starts_at__gte=lo).values_list("session_id", flat=True))
    ctx = PersonContext.load(user)
    now = timezone.now()
    result = []
    for s in sessions:
        my = mine.get(s.pk)
        if my:
            block, warning = None, ctx.warning_for(s)
        else:
            block, warning = ctx.check(s, booked_count=s.booked, now=now)
        result.append({
            "session": s,
            "booked": s.booked,
            "free": max(s.capacity - s.booked, 0),
            "my_booking": my,
            "can_book": my is None and block is None,
            "block": {"rule_code": block.rule_code, "text": block.message} if block else None,
            "warning": warning,
            "interested": s.pk in interested,
        })
    return result


def roster(session: Session) -> dict:
    bookings = list(session.bookings.filter(status__in=ACTIVE_STATUSES).select_related("user__employee", "user__guest_booking"))
    interests = list(session.interests.select_related("user__employee", "user__guest_booking"))
    rooms = room_codes_for([b.user for b in bookings] + [i.user for i in interests], local_date(session.starts_at))
    return {
        "team_names": session.team_names or {},
        "bookings": [
            {"id": b.pk, "user": b.user_id, "full_name": person_name(b.user), "room_code": rooms.get(b.user_id, ""),
             "seat_code": b.seat_code, "status": b.status, "attendance": b.attendance}
            for b in bookings
        ],
        "interested": [
            {"user": i.user_id, "full_name": person_name(i.user), "room_code": rooms.get(i.user_id, ""), "created_at": i.created_at}
            for i in interests
        ],
    }

