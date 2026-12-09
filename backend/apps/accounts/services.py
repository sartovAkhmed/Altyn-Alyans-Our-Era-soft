"""Account services: demo users, login (demo / Google / guest), guest codes, unknown-email handling (A1-A5, A8)."""

import secrets

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework_simplejwt.tokens import RefreshToken

from apps.audit.services import log_action
from apps.camps.models import Camp
from apps.core.exceptions import RuleViolation, ServiceError

from .models import Role, UnknownLoginAttempt, User


def ensure_demo_users() -> list[User]:
    """Create one demo user per role (used by demo login, A8). Data-driven: no hardcoded names/ids."""
    from apps.housing.models import Stay, StayStatus
    from apps.sports.models import Section

    users = []
    camps = list(Camp.objects.order_by("id"))
    first_camp = camps[0] if camps else None

    def upsert(username, role, first_name, **extra):
        user, _ = User.objects.update_or_create(
            username=username, defaults={"role": role, "first_name": first_name, "is_demo": True, **extra}
        )
        if not user.has_usable_password():
            user.set_unusable_password()
            user.save(update_fields=["password"])
        users.append(user)
        return user

    upsert("demo_superadmin", Role.SUPERADMIN, "Суперадмин", is_staff=True, is_superuser=True)
    upsert("demo_hr", Role.HR, "Отдел кадров")
    upsert("demo_sport_admin", Role.SPORT_ADMIN, "Админ спорта")
    for i, camp in enumerate(camps, start=1):
        upsert(f"demo_commandant_{i}", Role.COMMANDANT, f"Комендант: {camp.name}", camp=camp)

    # Instructors: one user per distinct instructor name in sections.
    for i, name in enumerate(sorted({s.instructor_name for s in Section.objects.exclude(instructor_name="")}), start=1):
        user = upsert(f"demo_instructor_{i}", Role.INSTRUCTOR, name)
        Section.objects.filter(instructor_name=name, instructor__isnull=True).update(instructor=user)

    # Worker: an employee who currently lives in the first camp.
    stay = (
        Stay.objects.filter(employee__isnull=False, status=StayStatus.CONFIRMED, bed__room__floor__building__camp=first_camp)
        .select_related("employee").order_by("-date_to", "employee__tab_number").first()
    )
    if stay:
        User.objects.filter(employee=stay.employee).exclude(username="demo_worker").update(employee=None)
        upsert("demo_worker", Role.WORKER, stay.employee.full_name, employee=stay.employee, camp=None)
    guest_stay = (
        Stay.objects.filter(guest_booking__isnull=False, status=StayStatus.CONFIRMED)
        .select_related("guest_booking").order_by("-date_to").first()
    )
    if guest_stay:
        User.objects.filter(guest_booking=guest_stay.guest_booking).exclude(username="demo_guest").update(guest_booking=None)
        upsert("demo_guest", Role.GUEST, guest_stay.guest_booking.full_name, guest_booking=guest_stay.guest_booking)
    return users


# --------------------------------------------------------------------------- tokens / profile


def serialize_me(user: User) -> dict:
    camp_id = user.effective_camp_id
    camp_name = None
    if camp_id:
        camp_name = Camp.objects.filter(pk=camp_id).values_list("name", flat=True).first()
    return {
        "id": user.pk,
        "username": user.username,
        "full_name": user.get_full_name() or user.username,
        "email": user.email,
        "role": user.role,
        "camp": camp_id,
        "camp_name": camp_name,
        "employee": user.employee_id,
        "guest_booking": user.guest_booking_id,
        "language": user.language,
        "is_demo": user.is_demo,
    }


def issue_tokens(user: User) -> dict:
    """JWT pair; the 7-day refresh lifetime is the offline session window (A4)."""
    refresh = RefreshToken.for_user(user)
    return {"access": str(refresh.access_token), "refresh": str(refresh), "user": serialize_me(user)}


def auth_config() -> dict:
    return {"demo_login": bool(settings.DEMO_LOGIN), "google_client_id": settings.GOOGLE_CLIENT_ID}


# --------------------------------------------------------------------------- demo login (A8)


def _require_demo():
    if not settings.DEMO_LOGIN:
        raise RuleViolation("A8", _("Demo login is disabled"), status_code=403)


def list_demo_users() -> list[dict]:
    _require_demo()
    if not User.objects.filter(is_demo=True).exists():
        ensure_demo_users()
    result = []
    for u in User.objects.filter(is_demo=True, is_active=True).order_by("id"):
        camp = u.camp or (u.employee.camp if u.employee_id else None)
        result.append(
            {"username": u.username, "role": u.role, "full_name": u.get_full_name() or u.username,
             "camp_name": camp.name if camp else None}
        )
    return result


def demo_login(username: str | None = None, role: str | None = None) -> dict:
    _require_demo()
    if not User.objects.filter(is_demo=True).exists():
        ensure_demo_users()
    qs = User.objects.filter(is_demo=True, is_active=True).order_by("id")
    if username:
        user = qs.filter(username=username).first()
    elif role:
        user = qs.filter(role=role).first()
    else:
        raise ServiceError(_("Provide username or role"), code="invalid")
    if user is None:
        raise ServiceError(_("Demo user not found"), code="not_found", status_code=404)
    return issue_tokens(user)


# --------------------------------------------------------------------------- Google login (A1, A2, A5)


def verify_google_token(credential: str) -> dict:
    """Verify a Google ID token and return its claims. Isolated so tests can patch it."""
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    if not settings.GOOGLE_CLIENT_ID:
        raise ServiceError(_("Google login is not configured"), code="google_not_configured", status_code=503)
    try:
        claims = id_token.verify_oauth2_token(credential, google_requests.Request(), settings.GOOGLE_CLIENT_ID)
    except ValueError:
        raise ServiceError(_("Invalid Google token"), code="invalid_token", status_code=401)
    if not claims.get("email_verified", True):
        raise ServiceError(_("Google email is not verified"), code="invalid_token", status_code=401)
    return claims


def google_login(credential: str) -> dict:
    claims = verify_google_token(credential)
    return login_by_email(claims.get("email", ""), claims.get("name", ""))


def login_by_email(email: str, full_name: str = "") -> dict:
    """A1: email must exist on an active Employee or User. A2: unknown -> 403 + notify. A5: deactivated -> 403."""
    from apps.staff.models import Employee

    email = (email or "").strip().lower()
    if not email:
        raise ServiceError(_("Email is required"), code="invalid")
    user = User.objects.filter(email__iexact=email).select_related("employee").first()
    if user is not None:
        if not user.is_active or (user.employee_id and not user.employee.is_active):
            raise RuleViolation("A5", _("Account is deactivated"), status_code=403)
        return issue_tokens(user)
    employee = Employee.objects.filter(email__iexact=email).first()
    if employee is None:
        record_unknown_login(email, full_name)
        raise RuleViolation("A2", _("Email is not in the directory. Administrator has been notified."), status_code=403)
    if not employee.is_active:
        raise RuleViolation("A5", _("Account is deactivated"), status_code=403)
    return issue_tokens(_worker_user_for(employee))


def _worker_user_for(employee) -> User:
    """Auto-create a worker User on first Google login."""
    user = User.objects.filter(employee=employee).first()
    if user:
        if not user.email:
            user.email = employee.email
            user.save(update_fields=["email"])
        return user
    parts = employee.full_name.split()
    with transaction.atomic():
        user = User.objects.create(
            username=f"emp_{employee.tab_number}",
            email=employee.email,
            role=Role.WORKER,
            employee=employee,
            first_name=" ".join(parts[1:])[:150],
            last_name=(parts[0] if parts else "")[:150],
        )
        user.set_unusable_password()
        user.save(update_fields=["password"])
        log_action(None, "user.create", user, after={"role": user.role, "employee": employee.pk}, camp=employee.camp_id,
                   reason="first google login")
    return user


def record_unknown_login(email: str, full_name: str = "") -> UnknownLoginAttempt:
    from apps.notifications.models import NotificationKind
    from apps.notifications.services import notify_role

    attempt = UnknownLoginAttempt.objects.filter(email__iexact=email, resolved=False).first()
    if attempt is None:
        attempt = UnknownLoginAttempt.objects.create(email=email, full_name=full_name)
        notify_role(
            Role.SUPERADMIN, NotificationKind.UNKNOWN_EMAIL,
            {"title_key": "notifications:unknown_email", "params": {"email": email, "full_name": full_name},
             "attempt_id": attempt.pk},
        )
    log_action(None, "auth.unknown_login", attempt, after={"email": email})
    return attempt


def resolve_unknown_login(actor, attempt_id: int, employee_id: int) -> UnknownLoginAttempt:
    """Admin links the unknown email to an employee; the attempt is closed."""
    from apps.staff.services import link_email

    attempt = UnknownLoginAttempt.objects.filter(pk=attempt_id).first()
    if attempt is None:
        raise ServiceError(_("Not found"), code="not_found", status_code=404)
    with transaction.atomic():
        link_email(actor, employee_id, attempt.email)
        attempt.resolved = True
        attempt.save(update_fields=["resolved"])
        log_action(actor, "auth.unknown_login.resolve", attempt, before={"resolved": False}, after={"resolved": True, "employee": employee_id})
    return attempt


# --------------------------------------------------------------------------- guest login (A3)


def issue_guest_code(booking, actor=None) -> str:
    """Generate a new 6-digit code, store only its hash and return the plain code (shown once)."""
    code = f"{secrets.randbelow(10**6):06d}"
    booking.access_code_hash = make_password(code)
    booking.save(update_fields=["access_code_hash"])
    log_action(actor, "guest_booking.reissue_code", booking, camp=booking.camp_id, reason="access code issued")
    return code


def guest_login(booking_id: str, code: str) -> dict:
    from apps.housing.models import GuestBooking, GuestBookingStatus

    booking = GuestBooking.objects.filter(external_id=(booking_id or "").strip()).first()
    if booking is None or not booking.access_code_hash or not check_password(str(code or ""), booking.access_code_hash):
        raise ServiceError(_("Invalid booking number or code"), code="invalid_credentials", status_code=403)
    today = timezone.localdate()
    if booking.status == GuestBookingStatus.CANCELLED or not (booking.date_from <= today <= booking.date_to):
        raise RuleViolation(
            "A3", _("The code is valid only during the booking dates"),
            {"date_from": booking.date_from.isoformat(), "date_to": booking.date_to.isoformat()}, status_code=403,
        )
    user = User.objects.filter(guest_booking=booking).first()
    if user is None:
        user = User.objects.create(
            username=f"guest_{booking.external_id}", role=Role.GUEST, guest_booking=booking,
            first_name=booking.full_name[:150], email=None,
        )
        user.set_unusable_password()
        user.save(update_fields=["password"])
        log_action(None, "user.create", user, after={"role": user.role, "guest_booking": booking.pk}, camp=booking.camp_id)
    return issue_tokens(user)


def list_users(role: str | None = None) -> list[dict]:
    """Directory of users for pickers (e.g. section instructor). Read-only."""
    qs = User.objects.filter(is_active=True).order_by("last_name", "first_name", "username")
    if role:
        qs = qs.filter(role=role)
    return [{"id": u.pk, "username": u.username, "full_name": u.get_full_name() or u.username, "role": u.role} for u in qs]
