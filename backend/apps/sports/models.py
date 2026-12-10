from django.conf import settings
from django.db import models
from django.db.models import Q


class LayoutTemplate(models.TextChoices):
    CARDS = "cards", "Cards"  # free visit, only session
    SEATS = "seats", "Seat grid"
    TEAMS = "teams", "Field with teams"
    GYM = "gym", "Gym with machines"


class SportObject(models.Model):
    camp = models.ForeignKey("camps.Camp", on_delete=models.PROTECT, related_name="sport_objects")
    name = models.CharField(max_length=255)
    layout_template = models.CharField(max_length=10, choices=LayoutTemplate.choices, default=LayoutTemplate.CARDS)
    # Layout spec, e.g. {"seats": [{"code": "A1", "x": 0, "y": 0, "label": "..."}], "teams": [...]}
    layout = models.JSONField(default=dict, blank=True)
    capacity = models.PositiveIntegerField(default=10)

    class Meta:
        ordering = ["camp_id", "name"]
        constraints = [models.UniqueConstraint(fields=["camp", "name"], name="uniq_sport_object_per_camp")]

    def __str__(self):
        return self.name


class ActivityType(models.Model):
    name = models.CharField(max_length=255, unique=True)  # "Свободное посещение", "Секция"
    requires_booking = models.BooleanField(default=True)
    has_instructor = models.BooleanField(default=False)
    cancel_window_minutes = models.PositiveIntegerField(default=60)  # SP8 default

    def __str__(self):
        return self.name


class Section(models.Model):
    sport_object = models.ForeignKey(SportObject, on_delete=models.PROTECT, related_name="sections")
    activity_type = models.ForeignKey(ActivityType, on_delete=models.PROTECT, related_name="sections")
    name = models.CharField(max_length=255, blank=True)
    instructor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="sections")
    instructor_name = models.CharField(max_length=255, blank=True)
    capacity_override = models.PositiveIntegerField(null=True, blank=True)
    cancel_window_minutes = models.PositiveIntegerField(null=True, blank=True)  # SP8 per section, null = from type
    # SP21: field with teams - the section decides how many teams and players; the object is only the field.
    teams_count = models.PositiveSmallIntegerField(null=True, blank=True)
    team_size = models.PositiveSmallIntegerField(null=True, blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["sport_object_id", "id"]

    def __str__(self):
        return self.name or f"{self.sport_object} / {self.activity_type}"

    @property
    def capacity(self) -> int:
        return self.capacity_override or self.sport_object.capacity

    @property
    def effective_cancel_window(self) -> int:
        if self.cancel_window_minutes is not None:
            return self.cancel_window_minutes
        return self.activity_type.cancel_window_minutes


class ScheduleTemplate(models.Model):
    section = models.ForeignKey(Section, on_delete=models.CASCADE, related_name="schedule")
    weekday = models.PositiveSmallIntegerField()  # 0 = Monday
    start = models.TimeField()
    end = models.TimeField()  # may be < start (crosses midnight) - not in data, but supported

    class Meta:
        ordering = ["section_id", "weekday", "start"]


class Session(models.Model):
    section = models.ForeignKey(Section, on_delete=models.PROTECT, related_name="sessions")
    template = models.ForeignKey(ScheduleTemplate, null=True, blank=True, on_delete=models.SET_NULL, related_name="sessions")
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    capacity = models.PositiveIntegerField()
    is_cancelled = models.BooleanField(default=False)
    version = models.PositiveIntegerField(default=1)
    # SP20: this session's own layout on top of the section's one (same shape); null = the section's layout.
    layout = models.JSONField(null=True, blank=True)
    # SP19: team code -> name given by the first person who joined the empty team.
    team_names = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["starts_at"]
        constraints = [
            models.CheckConstraint(condition=Q(ends_at__gt=models.F("starts_at")), name="session_times_valid"),
            models.UniqueConstraint(fields=["section", "starts_at"], name="uniq_session_per_section_start"),
        ]


class BookingStatus(models.TextChoices):
    BOOKED = "booked", "Booked"
    PENDING = "pending", "Pending confirmation"  # offline (SP18)
    CANCELLED = "cancelled", "Cancelled"
    REJECTED = "rejected", "Rejected"  # offline booking rejected on sync


class Attendance(models.TextChoices):
    UNKNOWN = "", "Unknown"
    ATTENDED = "attended", "Attended"
    NO_SHOW = "no_show", "No show"


class Booking(models.Model):
    session = models.ForeignKey(Session, on_delete=models.PROTECT, related_name="bookings")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="bookings")
    seat_code = models.CharField(max_length=30, blank=True)
    status = models.CharField(max_length=10, choices=BookingStatus.choices, default=BookingStatus.BOOKED)
    attendance = models.CharField(max_length=10, choices=Attendance.choices, blank=True, default="")
    created_offline = models.BooleanField(default=False)
    client_id = models.CharField(max_length=64, blank=True)  # idempotency key for offline sync
    warning = models.CharField(max_length=255, blank=True)  # SP7
    cancel_reason = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["session_id", "created_at"]
        constraints = [
            # SP4: one active booking per person per session.
            models.UniqueConstraint(
                fields=["session", "user"], condition=Q(status__in=["booked", "pending"]), name="uniq_active_booking_sp4"
            ),
            models.UniqueConstraint(
                fields=["session", "seat_code"],
                condition=Q(status__in=["booked", "pending"]) & ~Q(seat_code=""),
                name="uniq_active_seat",
            ),
            # SP18: offline sync is idempotent by (user, client_id).
            models.UniqueConstraint(fields=["user", "client_id"], condition=~Q(client_id=""), name="uniq_booking_client_id"),
        ]


class Interest(models.Model):
    """SP10: person wanted to book a full session."""

    session = models.ForeignKey(Session, on_delete=models.CASCADE, related_name="interests")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="interests")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
        constraints = [models.UniqueConstraint(fields=["session", "user"], name="uniq_interest")]
