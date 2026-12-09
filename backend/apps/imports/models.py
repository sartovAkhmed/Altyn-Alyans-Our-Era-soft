from django.conf import settings
from django.db import models


class ImportStatus(models.TextChoices):
    PARSED = "parsed", "Parsed"  # validated, report ready, nothing applied
    APPLIED = "applied", "Applied"
    REJECTED = "rejected", "Rejected"  # whole file rejected (missing sheets/columns)
    SUPERSEDED = "superseded", "Superseded"


class ImportBatch(models.Model):
    file_name = models.CharField(max_length=255)
    file_hash = models.CharField(max_length=64, db_index=True)
    shift_date = models.DateField(null=True, blank=True)  # date of the shift change from title / file name
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    uploaded_at = models.DateTimeField(auto_now_add=True)
    applied_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=12, choices=ImportStatus.choices, default=ImportStatus.PARSED)
    previous = models.ForeignKey("self", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    # {"arrival": n, "departure": n, "errors": n, "warnings": n, "newcomers": n, "allocated": n, "pending": n}
    stats = models.JSONField(default=dict, blank=True)
    file_errors = models.JSONField(default=list, blank=True)  # whole-file errors

    class Meta:
        ordering = ["-uploaded_at"]


class RowStatus(models.TextChoices):
    OK = "ok", "OK"
    WARNING = "warning", "Warning"
    ERROR = "error", "Error"
    UNCHANGED = "unchanged", "Unchanged"  # same as previous upload
    SKIPPED = "skipped", "Skipped"


class ImportRow(models.Model):
    batch = models.ForeignKey(ImportBatch, on_delete=models.CASCADE, related_name="rows")
    sheet = models.CharField(max_length=10)  # arrival | departure
    row_no = models.PositiveIntegerField()
    raw = models.JSONField(default=dict)  # parsed cell values by column key
    status = models.CharField(max_length=10, choices=RowStatus.choices, default=RowStatus.OK)
    errors = models.JSONField(default=list, blank=True)  # [{"code": ..., "field": ..., "text": ...}]
    warnings = models.JSONField(default=list, blank=True)
    # {"change": "new|changed|removed|same", "fields": {f: {"system": .., "file": .., "choice": "system|file"}}}
    diff = models.JSONField(default=dict, blank=True)
    is_newcomer = models.BooleanField(default=False)
    applied_at = models.DateTimeField(null=True, blank=True)  # row already applied (partial apply by camp, A6)
    employee = models.ForeignKey("staff.Employee", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ["batch_id", "sheet", "row_no"]
        constraints = [models.UniqueConstraint(fields=["batch", "sheet", "row_no"], name="uniq_import_row")]
