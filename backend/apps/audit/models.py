from django.conf import settings
from django.db import models


class AuditLog(models.Model):
    """Immutable journal of every change (Q25): who, when, object, before/after, reason."""

    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    action = models.CharField(max_length=60)  # e.g. "stay.confirm", "room.update"
    object_type = models.CharField(max_length=60)
    object_id = models.CharField(max_length=60, blank=True)
    camp = models.ForeignKey("camps.Camp", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    before = models.JSONField(null=True, blank=True)
    after = models.JSONField(null=True, blank=True)
    reason = models.TextField(blank=True)
    at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-at", "-id"]
        indexes = [models.Index(fields=["object_type", "object_id"])]

    def save(self, *args, **kwargs):
        if self.pk and not kwargs.pop("force_audit_update", False):
            raise RuntimeError("AuditLog is read-only")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise RuntimeError("AuditLog is read-only")
