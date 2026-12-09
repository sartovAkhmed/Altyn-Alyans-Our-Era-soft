import uuid

from django.conf import settings
from django.db import models


class Category(models.TextChoices):
    BROKEN = "broken", "Broken"
    WATER_HEAT = "water_heat", "Water, heating"
    CLEANING = "cleaning", "Cleaning"
    BEDDING = "bedding", "Bedding"
    NOISE = "noise", "Noise, neighbour"
    OTHER = "other", "Other"


class Status(models.TextChoices):
    ACCEPTED = "accepted", "Accepted"
    IN_PROGRESS = "in_progress", "In progress"
    DONE = "done", "Done"
    CANCELLED = "cancelled", "Cancelled"


ACTIVE_STATUSES = (Status.ACCEPTED, Status.IN_PROGRESS)
# Forward-only order (RQ3). Cancelled and done are terminal.
STATUS_ORDER = {Status.ACCEPTED: 0, Status.IN_PROGRESS: 1, Status.DONE: 2}


def photo_path(instance, filename: str) -> str:
    """Random file name: the client-supplied name is never stored or used."""
    ext = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}.get(getattr(instance, "_photo_format", ""), "bin")
    return f"service_requests/{uuid.uuid4().hex}.{ext}"


class ServiceRequest(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="service_requests")
    camp = models.ForeignKey("camps.Camp", null=True, blank=True, on_delete=models.SET_NULL, related_name="service_requests")
    bed = models.ForeignKey("camps.Bed", null=True, blank=True, on_delete=models.SET_NULL, related_name="service_requests")
    location = models.CharField(max_length=60, blank=True)  # room code at the time of the request, shown as is
    category = models.CharField(max_length=20, choices=Category.choices)
    description = models.TextField(max_length=1000)
    photo = models.FileField(upload_to=photo_path, null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACCEPTED)
    resolution_comment = models.TextField(blank=True)
    handled_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    done_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["camp", "status"])]

    def __str__(self):
        return f"#{self.pk} {self.category} {self.status}"
