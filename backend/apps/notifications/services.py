"""Notifications: in-app + email via external provider (django-anymail). Used by all apps.

Contract (stable, other apps depend on it):
    notify(users, kind, payload, email=True) -> list[Notification]
    notify_role(role, kind, payload, camp_id=None, email=True)

`payload` is rendered by the client via i18n: {"title_key": "<ns>:<key>", "params": {...}, ...extra}.
"""

import logging
from collections.abc import Iterable

from django.conf import settings
from django.core.mail import send_mail
from django.utils import timezone

from .models import Notification

logger = logging.getLogger(__name__)


def _render_email(n: Notification) -> tuple[str, str]:
    payload = n.payload or {}
    subject = payload.get("subject") or "Альянс Алтын: уведомление"
    body = payload.get("text") or payload.get("title_key", "")
    params = payload.get("params") or {}
    if params:
        body += "\n\n" + "\n".join(f"{k}: {v}" for k, v in params.items())
    return subject, body


def notify(users, kind: str, payload: dict, email: bool = True) -> list[Notification]:
    if users is None:
        return []
    if not isinstance(users, Iterable) or hasattr(users, "pk"):
        users = [users]
    created = []
    for user in users:
        if user is None:
            continue
        n = Notification.objects.create(user=user, kind=kind, payload=payload or {})
        created.append(n)
        if email and user.email:
            try:
                subject, body = _render_email(n)
                send_mail(subject, body, settings.DEFAULT_FROM_EMAIL, [user.email], fail_silently=False)
                n.emailed_at = timezone.now()
                n.save(update_fields=["emailed_at"])
            except Exception:  # email provider failure must not break business operations
                logger.exception("Email notification failed for user %s", user.pk)
    return created


def notify_role(role: str, kind: str, payload: dict, camp_id=None, email: bool = True) -> list[Notification]:
    """Users of `role` in the camp (or without a camp) — plus superadmins, who oversee every camp."""
    from django.db.models import Q

    from apps.accounts.models import Role, User

    qs = User.objects.filter(Q(role=role) | Q(role=Role.SUPERADMIN), is_active=True)
    if camp_id is not None:
        qs = qs.filter(Q(camp_id=camp_id) | Q(camp__isnull=True) | Q(role=Role.SUPERADMIN))
    return notify(list(qs.distinct()), kind, payload, email=email)


def mark_read(user, notification_id) -> Notification:
    """Mark one own notification as read (read state is personal UI state, not audited)."""
    from rest_framework.exceptions import NotFound

    n = Notification.objects.filter(user=user, pk=notification_id).first()
    if n is None:
        raise NotFound()
    if n.read_at is None:
        n.read_at = timezone.now()
        n.save(update_fields=["read_at"])
    return n


def mark_all_read(user) -> int:
    return Notification.objects.filter(user=user, read_at__isnull=True).update(read_at=timezone.now())
