"""Audit helper. Every data-changing service must call `log_action`."""

from datetime import date, datetime
from decimal import Decimal

from django.db import models

from .models import AuditLog


def _jsonable(value):
    if isinstance(value, (date, datetime)):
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
