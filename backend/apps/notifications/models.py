from django.conf import settings
from django.db import models


class NotificationKind(models.TextChoices):
    BED_ASSIGNED = "bed_assigned", "Bed assigned"
    MOVED = "moved", "Moved"
    SESSION_CANCELLED = "session_cancelled", "Session cancelled"
    SESSION_CHANGED = "session_changed", "Session changed"
    BOOKING_AUTO_CANCELLED = "booking_auto_cancelled", "Booking auto-cancelled"
    BOOKING_REJECTED = "booking_rejected", "Offline booking rejected"
    SEAT_FREED = "seat_freed", "Seat freed"
    REQUEST_NEW = "request_new", "New service request"
    REQUEST_STATUS = "request_status", "Service request status changed"
    UNKNOWN_EMAIL = "unknown_email", "Unknown email login"
    DECISION_NEW = "decision_new", "New case needs a decision"
    PROPOSALS_NEW = "proposals_new", "New bed proposals to confirm"
    GENERIC = "generic", "Generic"


class Notification(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications")
    kind = models.CharField(max_length=30, choices=NotificationKind.choices)
    # Translatable on the client: {"title_key": ..., "params": {...}} plus any extra data.
    payload = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    read_at = models.DateTimeField(null=True, blank=True)
    emailed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
