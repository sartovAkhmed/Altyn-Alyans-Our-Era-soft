"""Camp structure services (A6): CRUD for camp -> building -> floor -> room -> bed with audit and delete protection."""

from django.db import IntegrityError, transaction
from django.db.models import Max
from django.db.models.deletion import ProtectedError
from django.utils import timezone
from django.utils.translation import gettext as _

from apps.accounts.models import Role
from apps.audit.services import log_action, snapshot
from apps.core.exceptions import RuleViolation, ServiceError
from apps.core.permissions import assert_camp_access

from .models import Bed, BedStatus, Building, BuildingDepartment, Camp, Floor, Room, RoomStatus

ACTION_NAMES = {
    Camp: "camp", Building: "building", Floor: "floor", Room: "room", Bed: "bed", BuildingDepartment: "building_department",
}


def camp_id_of(obj) -> int | None:
    """Camp that owns a structure object (used for A6 scoping and the audit journal)."""
    if isinstance(obj, Camp):
        return obj.pk
    if isinstance(obj, (Building, BuildingDepartment)):
        return obj.camp_id if isinstance(obj, Building) else obj.building.camp_id
    if isinstance(obj, Floor):
        return obj.building.camp_id
    if isinstance(obj, Room):
        return obj.floor.building.camp_id
    if isinstance(obj, Bed):
        return obj.room.floor.building.camp_id
    raise TypeError(obj)


def _in_use_stays(obj):
    """Active (not cancelled) stays that end after today: someone lives there now or will live later."""
    from apps.housing.models import Stay

    field = {Building: "bed__room__floor__building", Floor: "bed__room__floor", Room: "bed__room", Bed: "bed"}.get(type(obj))
    if field is None:
        return Stay.objects.none()
    return Stay.objects.filter(**{field: obj}, date_to__gt=timezone.localdate()).exclude(status="cancelled")


def _in_use_error(obj):
    return ServiceError(
        _("Cannot delete: someone lives here now or a future stay exists"), code="in_use", status_code=409,
        params={"object_type": ACTION_NAMES[type(obj)], "object_id": obj.pk},
    )


def _check_access(actor, camp_id):
    if actor.role == Role.SUPERADMIN:
        return
    assert_camp_access(actor, camp_id)


# --------------------------------------------------------------------------- generic CRUD


def create_entity(actor, model, data: dict):
    obj = model(**data)
    camp_id = camp_id_of(obj) if model is not Camp else None
    if model is Camp:
        if actor.role != Role.SUPERADMIN:
            raise ServiceError(_("Only a superadmin can create camps"), code="forbidden", status_code=403)
    else:
        _check_access(actor, camp_id)
    try:
        with transaction.atomic():
            obj.save()
            if isinstance(obj, Room):
                _sync_beds(obj)
            log_action(actor, f"{ACTION_NAMES[model]}.create", obj, after=snapshot(obj), camp=camp_id_of(obj))
    except IntegrityError:
        raise ServiceError(_("An object with the same code already exists"), code="duplicate", status_code=400)
    return obj


def _check_floor_sex(floor: Floor, is_female: bool):
    """H4 before a floor changes its 'female' flag: nobody who lives there now or later may end up on the wrong floor."""
    wrong = 0
    for stay in _in_use_stays(floor).select_related("employee", "guest_booking"):
        person = stay.employee or stay.guest_booking
        if person is not None and (person.sex == "F") != is_female:
            wrong += 1
    if wrong:
        text = (_("Men live or will live on this floor: it cannot become female (%(n)s)") if is_female
                else _("Women live or will live on this floor: it must stay female (%(n)s)"))
        raise RuleViolation("H4", text % {"n": wrong}, params={"floor_id": floor.pk, "count": wrong})


def _rename_beds(room: Room):
    """Bed codes follow the room code (`<room>-<n>`): keep them in step after a rename."""
    for bed in room.beds.all():
        code = f"{room.code}-{bed.number}"
        if bed.code != code:
            bed.code = code
            bed.save(update_fields=["code"])


def update_entity(actor, obj, data: dict):
    _check_access(actor, camp_id_of(obj))
    before = snapshot(obj)
    if isinstance(obj, Floor) and "is_female" in data and bool(data["is_female"]) != obj.is_female:
        _check_floor_sex(obj, bool(data["is_female"]))
    for key, value in data.items():
        setattr(obj, key, value)
    _check_access(actor, camp_id_of(obj))  # new parent must be in the actor's camp too
    try:
        with transaction.atomic():
            obj.save()
            if isinstance(obj, Room) and "capacity" in data:
                _sync_beds(obj)
            if isinstance(obj, Room) and before["code"] != obj.code:
                _rename_beds(obj)
            log_action(actor, f"{ACTION_NAMES[type(obj)]}.update", obj, before=before, after=snapshot(obj), camp=camp_id_of(obj))
    except IntegrityError:
        raise ServiceError(_("An object with the same code already exists"), code="duplicate", status_code=400)
    return obj


def _delete_children(obj):
    """Building → floors → rooms → beds are PROTECT links: delete the empty tree bottom-up. A bed that still has
    stays (even past ones) keeps the database protection, so the whole delete rolls back."""
    children = {Building: lambda o: o.floors.all(), Floor: lambda o: o.rooms.all(), Room: lambda o: o.beds.all()}
    get = children.get(type(obj))
    if get is None:
        return
    for child in list(get(obj)):
        _delete_children(child)
        child.delete()


def delete_entity(actor, obj):
    if isinstance(obj, Camp) and actor.role != Role.SUPERADMIN:
        raise ServiceError(_("Only a superadmin can delete camps"), code="forbidden", status_code=403)
    camp_id = camp_id_of(obj)
    _check_access(actor, camp_id)
    if _in_use_stays(obj).exists():
        raise _in_use_error(obj)
    before = snapshot(obj)
    try:
        with transaction.atomic():
            pk = obj.pk
            _delete_children(obj)
            obj.delete()
            log_action(actor, f"{ACTION_NAMES[type(obj)]}.delete", object_type=obj._meta.label_lower, object_id=pk,
                       before=before, camp=camp_id)
    except ProtectedError:
        # Child objects or historical stays still reference it.
        raise _in_use_error(obj)


# --------------------------------------------------------------------------- rooms and beds


def _sync_beds(room: Room):
    """Keep the number of beds equal to capacity: beds are named `<room>-<n>`."""
    beds = list(room.beds.order_by("number"))
    current = len(beds)
    if room.capacity > current:
        start = (beds[-1].number if beds else 0)
        for n in range(start + 1, start + 1 + room.capacity - current):
            Bed.objects.create(room=room, number=n, code=f"{room.code}-{n}")
    elif room.capacity < current:
        for bed in sorted(beds, key=lambda b: -b.number)[: current - room.capacity]:
            if _in_use_stays(bed).exists():
                raise _in_use_error(bed)
            try:
                with transaction.atomic():
                    bed.delete()
            except ProtectedError:
                raise _in_use_error(bed)


def create_bed(actor, room: Room, data: dict) -> Bed:
    """Add one extra bed to a room; capacity grows accordingly."""
    _check_access(actor, camp_id_of(room))
    with transaction.atomic():
        room = Room.objects.select_for_update().get(pk=room.pk)
        number = (room.beds.aggregate(m=Max("number"))["m"] or 0) + 1
        data = {k: v for k, v in data.items() if k in ("partner_a", "partner_b")}
        try:
            bed = Bed.objects.create(room=room, number=number, code=f"{room.code}-{number}", **data)
        except IntegrityError:
            raise ServiceError(_("An object with the same code already exists"), code="duplicate", status_code=400)
        count = room.beds.count()
        if room.capacity < count:
            room.capacity = count
            room.save(update_fields=["capacity"])
        log_action(actor, "bed.create", bed, after=snapshot(bed), camp=camp_id_of(bed))
    return bed


def delete_bed(actor, bed: Bed):
    room = bed.room
    delete_entity(actor, bed)
    if room.capacity > 1:
        room.capacity = max(1, room.beds.count())
        room.save(update_fields=["capacity"])


def set_room_position(actor, room: Room, plan_x, plan_y, plan_side) -> Room:
    _check_access(actor, camp_id_of(room))
    before = snapshot(room, ["plan_x", "plan_y", "plan_side"])
    room.plan_x, room.plan_y, room.plan_side = plan_x, plan_y, plan_side or ""
    room.save(update_fields=["plan_x", "plan_y", "plan_side"])
    log_action(actor, "room.position", room, before=before, after=snapshot(room, ["plan_x", "plan_y", "plan_side"]),
               camp=camp_id_of(room))
    return room


def set_bed_status(actor, bed: Bed, status: str, reason: str = "") -> Bed:
    """Active <-> repair / broken for one bed (H5). Taking a bed out of service sends its residents to
    'needs a decision', like a room under repair."""
    if status not in BedStatus.values:
        raise ServiceError(_("Unknown bed status"), code="invalid")
    _check_access(actor, camp_id_of(bed))
    with transaction.atomic():
        bed = Bed.objects.select_for_update().select_related("room__floor__building").get(pk=bed.pk)
        before = {"status": bed.status}
        if before["status"] == status:
            return bed
        bed.status = status
        bed.save(update_fields=["status"])
        log_action(actor, "bed.set_status", bed, before=before, after={"status": status}, reason=reason,
                   camp=camp_id_of(bed))
        if status != BedStatus.ACTIVE and before["status"] == BedStatus.ACTIVE:
            from apps.housing.services import handle_bed_repair

            handle_bed_repair(bed, actor)
    return bed


def set_room_status(actor, room: Room, status: str, reason: str = "") -> Room:
    """Active <-> repair. Moving to repair sends current residents to 'needs a decision' (housing)."""
    if status not in RoomStatus.values:
        raise ServiceError(_("Unknown room status"), code="invalid")
    _check_access(actor, camp_id_of(room))
    before = {"status": room.status}
    with transaction.atomic():
        room.status = status
        room.save(update_fields=["status"])
        log_action(actor, "room.set_status", room, before=before, after={"status": status}, reason=reason, camp=camp_id_of(room))
        if status == RoomStatus.REPAIR and before["status"] != RoomStatus.REPAIR:
            try:
                from apps.housing.services import handle_room_repair
            except ImportError:  # housing service not deployed yet
                handle_room_repair = None
            if handle_room_repair:
                handle_room_repair(room, actor)
    return room
