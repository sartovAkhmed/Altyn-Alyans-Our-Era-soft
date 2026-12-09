"""Service requests of workers and guests (RULES 2a, RQ1-RQ4). All business logic lives here."""

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.translation import gettext as _
from PIL import Image, UnidentifiedImageError
from rest_framework.exceptions import NotFound, PermissionDenied

from apps.accounts.models import Role
from apps.audit.services import log_action, snapshot
from apps.core.exceptions import RuleViolation, ServiceError
from apps.core.permissions import camp_scope
from apps.notifications.models import NotificationKind
from apps.notifications.services import notify, notify_role

from .models import ACTIVE_STATUSES, STATUS_ORDER, Category, ServiceRequest, Status

MAX_ACTIVE = 5
MAX_DESCRIPTION = 1000
MAX_PHOTO_BYTES = 5 * 1024 * 1024
PHOTO_FORMATS = ("JPEG", "PNG", "WEBP")
AUTHOR_ROLES = (Role.WORKER, Role.GUEST)
HANDLER_ROLES = (Role.SUPERADMIN, Role.COMMANDANT)

# Plain-language text for e-mail notifications; the in-app text is translated on the client.
CATEGORY_RU = {"broken": "Сломалось", "water_heat": "Вода, тепло", "cleaning": "Уборка", "bedding": "Постельное",
               "noise": "Шум, сосед", "other": "Другое"}
STATUS_RU = {"accepted": "принята", "in_progress": "в работе", "done": "выполнена", "cancelled": "отменена"}


def current_stay(user, on=None):
    """The stay the person lives in today (the same one the pass shows)."""
    from apps.housing.models import Stay
    from apps.housing.services import ACTIVE, today

    if user.employee_id:
        who = Q(employee_id=user.employee_id)
    elif user.guest_booking_id:
        who = Q(guest_booking_id=user.guest_booking_id)
    else:
        return None
    on = on or today()
    return (Stay.objects.filter(who).filter(ACTIVE, date_from__lte=on, date_to__gt=on)
            .select_related("bed__room__floor__building").order_by("date_from").first())


def visible_requests(user, params=None):
    """Own requests for workers and guests; the camp's requests for the commandant; everything for the superadmin."""
    params = params or {}
    qs = ServiceRequest.objects.select_related("user", "camp")
    if user.role in AUTHOR_ROLES:
        qs = qs.filter(user=user)
    elif user.role in HANDLER_ROLES:
        ids = camp_scope(user)
        if ids is not None:
            qs = qs.filter(camp_id__in=ids)
        if params.get("camp"):
            qs = qs.filter(camp_id=params["camp"])
    else:
        return qs.none()
    if params.get("status") in Status.values:
        qs = qs.filter(status=params["status"])
    return qs


def can_view(user, req: ServiceRequest) -> bool:
    if user.role in AUTHOR_ROLES:
        return req.user_id == user.pk
    if user.role in HANDLER_ROLES:
        ids = camp_scope(user)
        return ids is None or req.camp_id in ids
    return False


def get_visible(user, pk) -> ServiceRequest:
    """A foreign request looks like 'not found' (A6)."""
    req = ServiceRequest.objects.select_related("user", "camp").filter(pk=pk).first()
    if req is None or not can_view(user, req):
        raise NotFound()
    return req


def _check_photo(photo):
    """RQ4: JPEG, PNG or WebP up to 5 MB, verified by content, not by the client's name or type."""
    if photo.size > MAX_PHOTO_BYTES:
        raise RuleViolation("RQ4", _("Фото больше 5 МБ"), status_code=400)
    try:
        img = Image.open(photo)
        fmt = img.format
        img.verify()
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError):
        raise RuleViolation("RQ4", _("Файл не похож на фото: нужен JPEG, PNG или WebP"), status_code=400) from None
    finally:
        photo.seek(0)
    if fmt not in PHOTO_FORMATS:
        raise RuleViolation("RQ4", _("Нужен JPEG, PNG или WebP"), status_code=400)
    return fmt


@transaction.atomic
def create_request(user, category: str, description: str, photo=None) -> ServiceRequest:
    if user.role not in AUTHOR_ROLES:
        raise PermissionDenied()
    if category not in Category.values:
        raise ServiceError(_("Выберите категорию"), code="invalid_category")
    description = (description or "").strip()
    if not description:
        raise RuleViolation("RQ4", _("Опишите, что случилось"), status_code=400)
    if len(description) > MAX_DESCRIPTION:
        raise RuleViolation("RQ4", _("Описание длиннее 1000 знаков"), status_code=400)
    stay = current_stay(user)
    if stay is None:
        raise RuleViolation("RQ1", _("Заявку можно подать, когда у вас есть койка"))
    # Serialise a person's submissions so two parallel taps cannot pass the RQ2 limit together.
    type(user).objects.select_for_update().get(pk=user.pk)
    active = ServiceRequest.objects.filter(user=user, status__in=ACTIVE_STATUSES).count()
    if active >= MAX_ACTIVE:
        raise RuleViolation("RQ2", _("Уже %(n)s активных заявок. Дождитесь выполнения") % {"n": MAX_ACTIVE},
                            params={"limit": MAX_ACTIVE})
    camp_id = stay.bed.room.floor.building.camp_id
    req = ServiceRequest(user=user, camp_id=camp_id, bed=stay.bed, location=stay.bed.room.code, category=category,
                         description=description)
    if photo is not None:
        req._photo_format = _check_photo(photo)
        req.photo = photo
    req.save()
    log_action(user, "service_request.create", req, after=snapshot(req, ["category", "status", "location", "camp"]),
               camp=camp_id)
    notify_role(Role.COMMANDANT, NotificationKind.REQUEST_NEW,
                {"title_key": "requests:notify.new", "category": category, "location": req.location, "request": req.pk,
                 "link": "/requests",
                 "text": f"Новая заявка: {CATEGORY_RU[category]} · {req.location}"}, camp_id=camp_id)
    return req


@transaction.atomic
def cancel_request(user, req: ServiceRequest) -> ServiceRequest:
    """RQ3: only the author, and only while the request is still just accepted."""
    if req.user_id != user.pk:
        raise NotFound()
    req = ServiceRequest.objects.select_for_update().get(pk=req.pk)
    if req.status != Status.ACCEPTED:
        raise RuleViolation("RQ3", _("Отменить можно только заявку, которую ещё не взяли в работу"))
    before = {"status": req.status}
    req.status = Status.CANCELLED
    req.save(update_fields=["status", "updated_at"])
    log_action(user, "service_request.cancel", req, before=before, after={"status": req.status}, camp=req.camp_id)
    return req


@transaction.atomic
def set_status(actor, req: ServiceRequest, new_status: str, comment: str = "") -> ServiceRequest:
    """RQ3: forward only. Commandant and superadmin of the request's camp."""
    if actor.role not in HANDLER_ROLES or not can_view(actor, req):
        raise NotFound()
    if new_status not in STATUS_ORDER:
        raise ServiceError(_("Недопустимый статус"), code="invalid_status")
    req = ServiceRequest.objects.select_for_update().get(pk=req.pk)
    if req.status not in STATUS_ORDER or STATUS_ORDER[new_status] <= STATUS_ORDER[req.status]:
        raise RuleViolation("RQ3", _("Статус заявки можно менять только вперёд"),
                            params={"from": req.status, "to": new_status})
    before = {"status": req.status, "resolution_comment": req.resolution_comment}
    req.status = new_status
    req.handled_by = actor
    comment = (comment or "").strip()
    if comment:
        req.resolution_comment = comment[:1000]
    if new_status == Status.DONE:
        req.done_at = timezone.now()
    req.save()
    log_action(actor, "service_request.set_status", req, before=before,
               after={"status": req.status, "resolution_comment": req.resolution_comment}, reason=comment, camp=req.camp_id)
    notify(req.user, NotificationKind.REQUEST_STATUS,
           {"title_key": f"requests:notify.status.{new_status}", "category": req.category, "request": req.pk,
            "link": "/m/requests",
            "text": f"Заявка «{CATEGORY_RU[req.category]}»: {STATUS_RU[new_status]}"})
    return req


def request_dict(req: ServiceRequest, user=None) -> dict:
    return {
        "id": req.pk,
        "category": req.category,
        "description": req.description,
        "status": req.status,
        "location": req.location,
        "has_photo": bool(req.photo),
        "author_name": req.user.get_full_name() or req.user.username,
        "camp": req.camp_id,
        "camp_name": req.camp.name if req.camp_id else None,
        "resolution_comment": req.resolution_comment,
        "created_at": req.created_at,
        "updated_at": req.updated_at,
        "done_at": req.done_at,
    }
