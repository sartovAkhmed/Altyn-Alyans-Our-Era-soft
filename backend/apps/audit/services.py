"""Audit helper. Every data-changing service must call `log_action`."""

from datetime import date, datetime, time
from decimal import Decimal

from django.db import models
from django.utils.timezone import localtime

from .models import AuditLog


def _jsonable(value):
    if isinstance(value, (date, datetime, time)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, models.Model):
        return value.pk
    if isinstance(value, dict):
        return {k: _jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple, set)):
        return [_jsonable(v) for v in value]
    return value


def snapshot(instance: models.Model, fields: list[str] | None = None) -> dict:
    """Serialize concrete model fields for before/after."""
    data = {}
    for f in instance._meta.concrete_fields:
        if fields and f.name not in fields:
            continue
        data[f.name] = _jsonable(getattr(instance, f.attname))
    return data


def log_action(actor, action: str, obj=None, *, object_type: str = "", object_id="", before=None, after=None,
               reason: str = "", camp=None) -> AuditLog:
    if obj is not None:
        object_type = object_type or obj._meta.label_lower
        object_id = object_id or obj.pk
    if actor is not None and not getattr(actor, "is_authenticated", False):
        actor = None
    return AuditLog.objects.create(
        actor=actor,
        action=action,
        object_type=object_type,
        object_id=str(object_id or ""),
        camp_id=camp.pk if isinstance(camp, models.Model) else camp,
        before=_jsonable(before),
        after=_jsonable(after),
        reason=reason or "",
    )


def audit_queryset(user, params):
    """Journal visible to the user: superadmin all, commandant only own camp (A6, SPEC §11)."""
    from apps.accounts.models import Role

    qs = AuditLog.objects.select_related("actor")
    if user.role != Role.SUPERADMIN:
        qs = qs.filter(camp_id=user.effective_camp_id) if user.effective_camp_id else qs.none()
    for param, lookup in (("object_type", "object_type"), ("object_id", "object_id"), ("actor", "actor_id"),
                          ("action", "action"), ("camp", "camp_id")):
        if params.get(param):
            qs = qs.filter(**{lookup: params[param]})
    if params.get("from"):
        qs = qs.filter(at__date__gte=params["from"])
    if params.get("to"):
        qs = qs.filter(at__date__lte=params["to"])
    if params.get("q"):
        qs = qs.filter(reason__icontains=params["q"])
    return qs


def audit_dict(entry: AuditLog) -> dict:
    actor = entry.actor
    return {
        "id": entry.pk,
        "actor": entry.actor_id,
        "actor_name": (actor.get_full_name() or actor.username) if actor else None,
        "action": entry.action,
        "object_type": entry.object_type,
        "object_id": entry.object_id,
        "camp": entry.camp_id,
        "before": entry.before,
        "after": entry.after,
        "reason": entry.reason,
        "at": entry.at,
    }


# --------------------------------------------------------------------------- object labels for the journal
# A journal row names its object the way people do ("П1-209-2", "Асанов Медер"), not by database id,
# and carries where to open it on the floor map. One query per object type for the whole page.

def _person(employee=None, guest=None) -> tuple[str, str | None]:
    if employee is not None:
        return employee.full_name, f"employee:{employee.pk}"
    if guest is not None:
        return guest.full_name, f"guest:{guest.pk}"
    return "", None


def _bed_ref(bed) -> dict:
    return {"floor": bed.room.floor_id, "room": bed.room_id, "bed": bed.pk}


def _label_bed(o):
    return o.code, _bed_ref(o)


def _label_room(o):
    return o.code, {"floor": o.floor_id, "room": o.pk}


def _label_floor(o):
    return f"{o.building.code} / {o.number}", {"floor": o.pk}


def _label_stay(o):
    name, person = _person(o.employee, o.guest_booking)
    return " · ".join(x for x in (name, o.bed.code) if x), {**_bed_ref(o.bed), "person": person, "date": o.date_from.isoformat()}


def _label_decision(o):
    name, person = _person(o.employee, o.guest_booking)
    return name or None, ({"person": person} if person else None)


def _label_employee(o):
    return f"{o.full_name} (№ {o.tab_number})", {"person": f"employee:{o.pk}"}


def _label_guest(o):
    return f"{o.external_id} {o.full_name}", {"person": f"guest:{o.pk}"}


def _label_request(o):
    return o.location or (o.bed.code if o.bed else None), (_bed_ref(o.bed) if o.bed else None)


def _label_booking(o):
    who = o.user.get_full_name() or o.user.username
    return f"{who} · {o.session.section}", None


def _label_session(o):
    return f"{o.section} · {localtime(o.starts_at):%d.%m %H:%M}", None


def _named(field):
    return lambda o: (getattr(o, field) or None, None)


# label_lower -> (select_related, label function returning (label, ref))
_LABELS = {
    "camps.bed": (["room"], _label_bed),
    "camps.room": ([], _label_room),
    "camps.floor": (["building"], _label_floor),
    "camps.building": ([], _named("code")),
    "camps.camp": ([], _named("name")),
    "housing.stay": (["bed__room", "employee", "guest_booking"], _label_stay),
    "housing.pendingdecision": (["employee", "guest_booking"], _label_decision),
    "housing.guestbooking": ([], _label_guest),
    "staff.employee": ([], _label_employee),
    "service_requests.servicerequest": (["bed__room"], _label_request),
    "sports.booking": (["user", "session__section__sport_object", "session__section__activity_type"], _label_booking),
    "sports.session": (["section__sport_object", "section__activity_type"], _label_session),
    "sports.section": (["sport_object", "activity_type"], lambda o: (str(o), None)),
    "sports.sportobject": ([], _named("name")),
    "imports.importbatch": ([], _named("file_name")),
}

# A deleted object is gone from the database: its last snapshot still knows what it was called.
_SNAPSHOT_NAMES = ("code", "full_name", "name", "external_id", "file_name")


def _from_snapshot(entry: AuditLog) -> str | None:
    for data in (entry.before, entry.after):
        if isinstance(data, dict):
            for key in _SNAPSHOT_NAMES:
                if data.get(key):
                    return str(data[key])
    return None


def object_labels(entries) -> dict[tuple[str, str], tuple[str | None, dict | None]]:
    """(object_type, object_id) -> (label, ref) for a page of journal entries; ref feeds the floor-map link."""
    from django.apps import apps

    wanted: dict[str, set[int]] = {}
    for e in entries:
        if e.object_type in _LABELS and e.object_id.isdigit():
            wanted.setdefault(e.object_type, set()).add(int(e.object_id))
    out = {}
    for object_type, ids in wanted.items():
        related, label = _LABELS[object_type]
        model = apps.get_model(object_type)
        for obj in model.objects.select_related(*related).filter(pk__in=ids):
            out[(object_type, str(obj.pk))] = label(obj)
    return out


def audit_dicts(entries) -> list[dict]:
    entries = list(entries)
    labels = object_labels(entries)
    rows = []
    for e in entries:
        label, ref = labels.get((e.object_type, e.object_id), (None, None))
        rows.append({**audit_dict(e), "object_label": label or _from_snapshot(e), "object_ref": ref})
    return rows
