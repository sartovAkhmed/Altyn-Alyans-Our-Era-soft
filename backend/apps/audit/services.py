"""Audit helper. Every data-changing service must call `log_action`."""

from datetime import date, datetime, time
from decimal import Decimal

from django.db import models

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
