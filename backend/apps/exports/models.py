from django.conf import settings
from django.db import models


class ExportTemplate(models.Model):
    """Saved set of checkboxes in the export builder (Q16)."""

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="export_templates")
    name = models.CharField(max_length=255)
    report = models.CharField(max_length=40)  # housing_on_date | free_beds | shortage | employees | sport_attendance
    fields = models.JSONField(default=list)
    format = models.CharField(max_length=5, default="xlsx")  # xlsx | csv | pdf
    filters = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
