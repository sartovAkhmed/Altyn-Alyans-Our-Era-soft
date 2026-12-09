from django.conf import settings
from django.contrib.postgres.constraints import ExclusionConstraint
from django.contrib.postgres.fields import DateRangeField, RangeOperators
from django.db import models
from django.db.models import Func, Q


class DateRange(Func):
    function = "daterange"
    output_field = DateRangeField()


class GuestBookingStatus(models.TextChoices):
    PENDING = "pending", "Pending"  # no bed yet
    ASSIGNED = "assigned", "Assigned"
    BLOCKED = "blocked", "Blocked"  # not enough beds (1.5)
    CANCELLED = "cancelled", "Cancelled"


class GuestBooking(models.Model):
    external_id = models.CharField(max_length=30, unique=True)  # Г-003
    full_name = models.CharField(max_length=255)
    sex = models.CharField(max_length=1)  # M | F
    organization = models.CharField(max_length=255, blank=True)
    purpose = models.CharField(max_length=255, blank=True)
    date_from = models.DateField()
    date_to = models.DateField()
    email = models.EmailField(blank=True)
    camp = models.ForeignKey("camps.Camp", null=True, blank=True, on_delete=models.SET_NULL, related_name="guest_bookings")
    access_code_hash = models.CharField(max_length=128, blank=True)  # A3: 6-digit code, hashed
    status = models.CharField(max_length=10, choices=GuestBookingStatus.choices, default=GuestBookingStatus.PENDING)
    block_reason = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["date_from", "external_id"]
        constraints = [models.CheckConstraint(condition=Q(date_to__gt=models.F("date_from")), name="guest_dates_valid")]

    def __str__(self):
        return f"{self.external_id} {self.full_name}"


class StayStatus(models.TextChoices):
    PROPOSED = "proposed", "Proposed"
    CONFIRMED = "confirmed", "Confirmed"
    CANCELLED = "cancelled", "Cancelled"


class StaySource(models.TextChoices):
    AUTO = "auto", "Auto"
    MANUAL = "manual", "Manual"
    IMPORT = "import", "Import"  # initial state from materials / data load


class Stay(models.Model):
    """A person on a bed for half-open interval [date_from, date_to)."""

    bed = models.ForeignKey("camps.Bed", on_delete=models.PROTECT, related_name="stays")
    employee = models.ForeignKey("staff.Employee", null=True, blank=True, on_delete=models.PROTECT, related_name="stays")
    guest_booking = models.ForeignKey(GuestBooking, null=True, blank=True, on_delete=models.PROTECT, related_name="stays")
    date_from = models.DateField()
    date_to = models.DateField()
    status = models.CharField(max_length=10, choices=StayStatus.choices, default=StayStatus.PROPOSED)
    source = models.CharField(max_length=10, choices=StaySource.choices, default=StaySource.AUTO)
    score = models.IntegerField(default=0)
    reason = models.JSONField(default=dict, blank=True)  # {"code": "own_bed", "text": ..., "params": {...}}
    rules_applied = models.JSONField(default=list, blank=True)  # [{"code": "S1", "points": 40}, ...]
    confirmed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    confirmed_at = models.DateTimeField(null=True, blank=True)
    import_batch = models.ForeignKey("imports.ImportBatch", null=True, blank=True, on_delete=models.SET_NULL, related_name="stays")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["date_from", "bed_id"]
        indexes = [models.Index(fields=["date_from", "date_to"])]
        constraints = [
            models.CheckConstraint(condition=Q(date_to__gt=models.F("date_from")), name="stay_dates_valid"),
            models.CheckConstraint(
                condition=(Q(employee__isnull=False, guest_booking__isnull=True) | Q(employee__isnull=True, guest_booking__isnull=False)),
                name="stay_exactly_one_person",
            ),
            # H7: no overlapping stays on one bed (database level).
            ExclusionConstraint(
                name="stay_bed_no_overlap_h7",
                expressions=[
                    ("bed", RangeOperators.EQUAL),
                    (DateRange("date_from", "date_to", models.Value("[)")), RangeOperators.OVERLAPS),
                ],
                condition=~Q(status="cancelled"),
            ),
        ]

    def __str__(self):
        return f"{self.bed_id} {self.date_from}..{self.date_to}"


class RuleConfig(models.Model):
    """Soft rule configuration S1..S6 (Q43). Admin can disable a rule or make it hard."""

    code = models.CharField(max_length=10, unique=True)
    enabled = models.BooleanField(default=True)
    is_hard = models.BooleanField(default=False)
    weight = models.IntegerField(default=0)
    params = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["code"]

    def __str__(self):
        return self.code


class DecisionKind(models.TextChoices):
    NEWCOMER = "newcomer", "Newcomer"
    NO_BED = "no_bed", "No bed"
    OWN_BED_BUSY = "own_bed_busy", "Own bed busy"
    CONFLICT = "conflict", "Conflict"
    REPAIR = "repair", "Room under repair"
    WARNING = "warning", "Warning"
    GUEST_SHORTAGE = "guest_shortage", "Guest shortage"


class PendingDecision(models.Model):
    """'Требует решения' list item."""

    kind = models.CharField(max_length=20, choices=DecisionKind.choices)
    employee = models.ForeignKey("staff.Employee", null=True, blank=True, on_delete=models.CASCADE, related_name="decisions")
    guest_booking = models.ForeignKey(GuestBooking, null=True, blank=True, on_delete=models.CASCADE, related_name="decisions")
    camp = models.ForeignKey("camps.Camp", null=True, blank=True, on_delete=models.CASCADE, related_name="decisions")
    date_from = models.DateField(null=True, blank=True)
    date_to = models.DateField(null=True, blank=True)
    rule_code = models.CharField(max_length=10, blank=True)
    reason = models.JSONField(default=dict, blank=True)  # {"code": ..., "text": ..., "params": {...}}
    import_batch = models.ForeignKey("imports.ImportBatch", null=True, blank=True, on_delete=models.SET_NULL, related_name="decisions")
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    resolution = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["resolved_at", "-created_at"]
