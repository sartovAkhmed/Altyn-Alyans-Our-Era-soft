"""Sports serializers: shape and input validation only. Business rules live in services.py."""

from rest_framework import serializers

from . import services
from .models import ActivityType, Booking, ScheduleTemplate, Section, Session, SportObject


class SportObjectSerializer(serializers.ModelSerializer):
    class Meta:
        model = SportObject
        fields = ["id", "camp", "name", "layout_template", "layout", "capacity"]


class ActivityTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ActivityType
        fields = ["id", "name", "requires_booking", "has_instructor", "cancel_window_minutes"]


class SectionSerializer(serializers.ModelSerializer):
    camp = serializers.IntegerField(source="sport_object.camp_id", read_only=True)
    object_name = serializers.CharField(source="sport_object.name", read_only=True)
    activity_type_name = serializers.CharField(source="activity_type.name", read_only=True)
    layout_template = serializers.CharField(source="sport_object.layout_template", read_only=True)
    capacity = serializers.SerializerMethodField()
    effective_cancel_window = serializers.IntegerField(read_only=True)

    class Meta:
        model = Section
        fields = ["id", "sport_object", "activity_type", "name", "instructor", "instructor_name", "capacity_override",
                  "cancel_window_minutes", "teams_count", "team_size", "is_active", "camp", "object_name", "activity_type_name", "layout_template",
                  "capacity", "effective_cancel_window"]

    def get_capacity(self, obj) -> int:
        return services.section_capacity(obj)


class ScheduleTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = ScheduleTemplate
        fields = ["id", "section", "weekday", "start", "end"]


class GenerateSessionsSerializer(serializers.Serializer):
    weeks = serializers.IntegerField(min_value=1, max_value=52, default=services.DEFAULT_WEEKS)
    start_date = serializers.DateField(required=False)


def section_brief(section: Section) -> dict:
    return {
        "id": section.pk,
        "name": str(section),
        "activity_type": section.activity_type.name,
        "layout_template": section.sport_object.layout_template,
        "instructor_name": section.instructor_name or (str(section.instructor) if section.instructor_id else ""),
    }


def object_brief(section: Section) -> dict:
    return {"id": section.sport_object_id, "name": section.sport_object.name, "camp_id": section.sport_object.camp_id}


def warning_of(booking: Booking):
    data = getattr(booking, "warning_data", None)
    if data:
        return data
    if booking.warning:
        return {"rule_code": "SP7", "text": booking.warning}
    return None


class SessionSerializer(serializers.ModelSerializer):
    section = serializers.SerializerMethodField()
    object = serializers.SerializerMethodField()
    booked = serializers.SerializerMethodField()
    free = serializers.SerializerMethodField()

    class Meta:
        model = Session
        fields = ["id", "section", "object", "template", "starts_at", "ends_at", "capacity", "booked", "free", "is_cancelled",
                  "version"]

    def get_section(self, obj):
        return section_brief(obj.section)

    def get_object(self, obj):
        return object_brief(obj.section)

    def _booked(self, obj):
        value = getattr(obj, "booked", None)
        return value if value is not None else services.active_count(obj)

    def get_booked(self, obj):
        return self._booked(obj)

    def get_free(self, obj):
        return max(obj.capacity - self._booked(obj), 0)


class SessionDetailSerializer(SessionSerializer):
    layout = serializers.SerializerMethodField()
    layout_template = serializers.CharField(source="section.sport_object.layout_template", read_only=True)
    taken_seats = serializers.SerializerMethodField()
    seats = serializers.SerializerMethodField()
    team_names = serializers.JSONField(read_only=True)
    layout_overridden = serializers.SerializerMethodField()

    class Meta(SessionSerializer.Meta):
        fields = SessionSerializer.Meta.fields + ["layout", "layout_template", "seats", "taken_seats", "team_names",
                                                  "layout_overridden"]

    def get_layout(self, obj):
        return services.session_layout(obj)

    def get_layout_overridden(self, obj) -> bool:
        return obj.layout is not None

    def get_taken_seats(self, obj):
        return services.taken_seats(obj)

    def get_seats(self, obj):
        return services.session_slots(obj) or []


class SessionLayoutSerializer(serializers.Serializer):
    layout = serializers.JSONField(required=False, allow_null=True, default=None)
    capacity = serializers.IntegerField(required=False, allow_null=True, default=None)
    dry_run = serializers.BooleanField(required=False, default=False)
    reason = serializers.CharField(required=False, allow_blank=True, default="")


class TeamNameSerializer(serializers.Serializer):
    team = serializers.CharField(max_length=30)
    name = serializers.CharField(allow_blank=True, max_length=200)


class SessionUpdateSerializer(serializers.Serializer):
    capacity = serializers.IntegerField(min_value=1, required=False)
    starts_at = serializers.DateTimeField(required=False)
    ends_at = serializers.DateTimeField(required=False)
    reason = serializers.CharField(required=False, allow_blank=True, default="")


class BookingSerializer(serializers.ModelSerializer):
    warning = serializers.SerializerMethodField()

    class Meta:
        model = Booking
        fields = ["id", "session", "user", "status", "seat_code", "warning", "attendance", "created_offline", "client_id",
                  "cancel_reason", "created_at", "cancelled_at"]

    def get_warning(self, obj):
        return warning_of(obj)


class MyBookingSerializer(BookingSerializer):
    session_info = serializers.SerializerMethodField()
    team_name = serializers.SerializerMethodField()

    class Meta(BookingSerializer.Meta):
        fields = BookingSerializer.Meta.fields + ["session_info", "team_name"]

    def get_team_name(self, obj) -> str:
        team = services.team_of(obj.session, obj.seat_code)
        return (obj.session.team_names or {}).get(team, "") if team else ""

    def get_session_info(self, obj):
        s = obj.session
        return {"id": s.pk, "starts_at": s.starts_at, "ends_at": s.ends_at, "is_cancelled": s.is_cancelled,
                "cancel_window_minutes": s.section.effective_cancel_window,
                "section": section_brief(s.section), "object": object_brief(s.section)}


class BookingCreateSerializer(serializers.Serializer):
    session = serializers.IntegerField()
    seat_code = serializers.CharField(required=False, allow_blank=True, default="", max_length=30)
    user = serializers.IntegerField(required=False)  # sport admin books on behalf (SP9)
    reason = serializers.CharField(required=False, allow_blank=True, default="")
    team_name = serializers.CharField(required=False, allow_blank=True, default="", max_length=200)  # SP19


class RecurringSerializer(serializers.Serializer):
    section = serializers.IntegerField()
    weekdays = serializers.ListField(child=serializers.IntegerField(min_value=0, max_value=6), allow_empty=False)
    until = serializers.DateField(required=False, allow_null=True)
    template = serializers.IntegerField(required=False, allow_null=True)
    team_name = serializers.CharField(required=False, allow_blank=True, default="", max_length=200)  # SP19


class ReasonSerializer(serializers.Serializer):
    reason = serializers.CharField(required=False, allow_blank=True, default="")


class SyncItemSerializer(serializers.Serializer):
    client_id = serializers.CharField(max_length=64)
    session = serializers.IntegerField()
    seat_code = serializers.CharField(required=False, allow_blank=True, default="", max_length=30)
    team_name = serializers.CharField(required=False, allow_blank=True, default="", max_length=200)  # SP19
    created_at = serializers.DateTimeField(required=False, allow_null=True)


class SyncSerializer(serializers.Serializer):
    items = SyncItemSerializer(many=True)


class InterestCreateSerializer(serializers.Serializer):
    session = serializers.IntegerField()


class AttendanceItemSerializer(serializers.Serializer):
    booking = serializers.IntegerField()
    attendance = serializers.ChoiceField(choices=["attended", "no_show", ""])


class AttendanceSerializer(serializers.Serializer):
    items = AttendanceItemSerializer(many=True)
    reason = serializers.CharField(required=False, allow_blank=True, default="")


class AvailableQuerySerializer(serializers.Serializer):
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)


def available_item(item: dict) -> dict:
    s = item["session"]
    my = item["my_booking"]
    return {
        "id": s.pk,
        "section": section_brief(s.section),
        "object": object_brief(s.section),
        "starts_at": s.starts_at,
        "ends_at": s.ends_at,
        "capacity": s.capacity,
        "booked": item["booked"],
        "free": item["free"],
        "my_booking": {"id": my.pk, "status": my.status, "seat_code": my.seat_code} if my else None,
        "can_book": item["can_book"],
        "block": item["block"],
        "warning": item["warning"],
        "interested": item["interested"],
    }
