"""Staff directory services: create/update with manual-override tracking, deactivate (Q14), link email."""

from django.db import IntegrityError, transaction
from django.db.models import OuterRef, Q, Subquery
from django.utils import timezone
from django.utils.translation import gettext as _

from apps.accounts.models import User
from apps.audit.services import log_action, snapshot
from apps.core.exceptions import ServiceError
from apps.core.permissions import assert_camp_access, filter_by_camp

from .models import Employee

# Fields that, when edited in the app, are remembered so an Excel re-import does not silently overwrite them (Q9).
OVERRIDE_FIELDS = ("full_name", "sex", "department", "position", "category", "camp", "shift", "rotation_group", "email", "partner")


def _fk_to_id(data: dict) -> dict:
    out = {}
    for key, value in data.items():
        out[key] = value.pk if hasattr(value, "pk") else value
    return out


def employees_queryset(user, params=None):
    """Directory scoped to the user's camp (A6) with the current bed code annotated (few queries)."""
    from apps.housing.models import Stay

    params = params or {}
    today = timezone.localdate()
    current_bed = Stay.objects.filter(employee=OuterRef("pk"), date_from__lte=today, date_to__gt=today).exclude(
        status="cancelled"
    )
    qs = (
        filter_by_camp(Employee.objects.all(), user, "camp")
        .select_related("department", "partner")
        .annotate(bed_code=Subquery(current_bed.order_by("date_from").values("bed__code")[:1]))
    )
    search = (params.get("search") or "").strip()
    if search:
        qs = qs.filter(Q(full_name__icontains=search) | Q(tab_number__icontains=search) | Q(email__icontains=search))
    for param, lookup in (("camp", "camp_id"), ("department", "department_id"), ("shift", "shift"), ("sex", "sex"),
                          ("category", "category")):
        if params.get(param):
            qs = qs.filter(**{lookup: params[param]})
    if params.get("is_active") not in (None, ""):
        qs = qs.filter(is_active=str(params["is_active"]).lower() in ("1", "true", "yes"))
    return qs.order_by("tab_number")


def _same_name_warnings(full_name: str, exclude_pk=None) -> list[dict]:
    qs = Employee.objects.filter(full_name__iexact=full_name.strip())
    if exclude_pk:
        qs = qs.exclude(pk=exclude_pk)
    return [
        {"code": "same_name", "text": _("An employee with the same full name exists"),
         "params": {"id": e.pk, "tab_number": e.tab_number}}
        for e in qs[:5]
    ]


def _check_unique(data: dict, exclude_pk=None):
    if data.get("tab_number") is not None:
        qs = Employee.objects.filter(tab_number=data["tab_number"])
        if exclude_pk:
            qs = qs.exclude(pk=exclude_pk)
        if qs.exists():
            raise ServiceError(_("Tab number is already used"), code="duplicate_tab_number", params={"field": "tab_number"})
    if data.get("email"):
        qs = Employee.objects.filter(email__iexact=data["email"])
        if exclude_pk:
            qs = qs.exclude(pk=exclude_pk)
        user_qs = User.objects.filter(email__iexact=data["email"])
        if exclude_pk:
            user_qs = user_qs.exclude(employee_id=exclude_pk)
        if qs.exists() or user_qs.exists():
            raise ServiceError(_("Email is already used"), code="duplicate_email", params={"field": "email"})


def create_employee(actor, data: dict) -> tuple[Employee, list[dict]]:
    data = dict(data)
    if not data.get("email"):
        data["email"] = None
    else:
        data["email"] = data["email"].strip().lower()
    camp = data.get("camp")
    assert_camp_access(actor, camp.pk if hasattr(camp, "pk") else camp)
    _check_unique(data)
    try:
        with transaction.atomic():
            employee = Employee.objects.create(**data)
            log_action(actor, "employee.create", employee, after=snapshot(employee), camp=employee.camp_id)
    except IntegrityError:
        raise ServiceError(_("Tab number or email is already used"), code="duplicate")
    return employee, _same_name_warnings(employee.full_name, employee.pk)


def update_employee(actor, employee: Employee, data: dict) -> tuple[Employee, list[dict]]:
    assert_camp_access(actor, employee.camp_id)
    data = dict(data)
    if "email" in data:
        data["email"] = (data["email"] or "").strip().lower() or None
    if "camp" in data:
        assert_camp_access(actor, data["camp"].pk if hasattr(data["camp"], "pk") else data["camp"])
    _check_unique(data, exclude_pk=employee.pk)
    before = snapshot(employee)
    now = timezone.now().isoformat()
    overrides = dict(employee.manual_overrides or {})
    for key, value in data.items():
        old = getattr(employee, key + "_id") if key in ("department", "camp", "partner") else getattr(employee, key)
        setattr(employee, key, value)
        new = value.pk if hasattr(value, "pk") else value
        if key in OVERRIDE_FIELDS and old != new:
            overrides[key] = {"value": new, "by": actor.pk, "at": now}
    employee.manual_overrides = overrides
    try:
        with transaction.atomic():
            employee.save()
            if "email" in data and hasattr(employee, "user") and employee.user:
                User.objects.filter(pk=employee.user.pk).update(email=employee.email)
            log_action(actor, "employee.update", employee, before=before, after=snapshot(employee), camp=employee.camp_id)
            if before.get("shift") != employee.shift or before.get("camp") != employee.camp_id:
                # SP12: shift or camp changed -> conflicting future sport bookings are cancelled.
                from apps.housing.services import sync_sport_bookings

                sync_sport_bookings(employee, actor, "shift/camp changed")
    except IntegrityError:
        raise ServiceError(_("Tab number or email is already used"), code="duplicate")
    return employee, _same_name_warnings(employee.full_name, employee.pk)


def deactivate_employee(actor, employee: Employee, reason: str = "") -> Employee:
    """Dismissed employee is deactivated, never deleted: bed and future stays are released, sport bookings cancelled (A5, Q14)."""
    assert_camp_access(actor, employee.camp_id)
    today = timezone.localdate()
    before = {"is_active": employee.is_active}
    with transaction.atomic():
        employee.is_active = False
        employee.save(update_fields=["is_active", "updated_at"])
        user = User.objects.filter(employee=employee).first()
        if user:
            user.is_active = False  # blocks existing tokens too (A5)
            user.save(update_fields=["is_active"])
        log_action(actor, "employee.deactivate", employee, before=before, after={"is_active": False}, reason=reason,
                   camp=employee.camp_id)
        try:
            from apps.housing.services import release_employee
        except ImportError:
            release_employee = None
        if release_employee:
            release_employee(employee, today, actor, reason)
        if user:
            try:
                from apps.sports.services import cancel_all_future_bookings
            except ImportError:
                cancel_all_future_bookings = None
            if cancel_all_future_bookings:
                cancel_all_future_bookings(user, actor, reason)
    return employee


def link_email(actor, employee_id, email: str) -> Employee:
    """Admin links an email manually (e.g. after an unknown-email login attempt, A2)."""
    employee = Employee.objects.filter(pk=employee_id).first()
    if employee is None:
        raise ServiceError(_("Employee not found"), code="not_found", status_code=404)
    assert_camp_access(actor, employee.camp_id)
    email = (email or "").strip().lower()
    if not email:
        raise ServiceError(_("Email is required"), code="invalid")
    _check_unique({"email": email}, exclude_pk=employee.pk)
    before = {"email": employee.email}
    with transaction.atomic():
        employee.email = email
        overrides = dict(employee.manual_overrides or {})
        overrides["email"] = {"value": email, "by": actor.pk, "at": timezone.now().isoformat()}
        employee.manual_overrides = overrides
        employee.save(update_fields=["email", "manual_overrides", "updated_at"])
        User.objects.filter(employee=employee).update(email=email)
        log_action(actor, "employee.link_email", employee, before=before, after={"email": email}, camp=employee.camp_id)
    return employee
