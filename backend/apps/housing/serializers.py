"""Housing serializers: input validation and output shapes from docs/API.md. No business logic here."""

from rest_framework import serializers

from apps.camps.models import Bed

from .messages import localize_reason
from .models import GuestBooking, PendingDecision, RuleConfig, Stay


# ---------------------------------------------------------------------------
# Output helpers (plain functions: shapes are fixed by the API contract)
# ---------------------------------------------------------------------------
def employee_person(emp) -> dict | None:
    if emp is None:
        return None
    return {
        "type": "employee",
        "id": emp.id,
        "tab_number": emp.tab_number,
        "external_id": None,
        "full_name": emp.full_name,
        "sex": emp.sex,
        "department": emp.department.name if emp.department_id else None,
        "position": emp.position,
        "category": emp.category,
        "shift": emp.shift,
        "rotation_group": emp.rotation_group,
        "camp_id": emp.camp_id,
        "organization": None,
    }


def guest_person(g) -> dict | None:
    if g is None:
        return None
    return {
        "type": "guest",
        "id": g.id,
        "tab_number": None,
        "external_id": g.external_id,
        "full_name": g.full_name,
        "sex": g.sex,
        "department": None,
        "position": None,
        "category": None,
        "shift": None,
        "rotation_group": None,
        "camp_id": g.camp_id,
        "organization": g.organization,
    }


def stay_person(stay) -> dict | None:
    return employee_person(stay.employee) if stay.employee_id else guest_person(stay.guest_booking)


def localize_rules(rules_applied):
    from .messages import MESSAGES, render

    out = []
    for item in rules_applied or []:
        item = dict(item)
        code = item.get("msg_code")
        if code in MESSAGES:
            item["text"] = render(code, item.get("params") or {})
        out.append(item)
    return out


def stay_dict(stay: Stay | None) -> dict | None:
    if stay is None:
        return None
    bed = stay.bed
    room = bed.room
    building = room.floor.building
    return {
        "id": stay.id,
        "bed": {"id": bed.id, "code": bed.code, "room_code": room.code, "building_code": building.code,
                "camp_id": building.camp_id},
        "person": stay_person(stay),
        "date_from": stay.date_from.isoformat(),
        "date_to": stay.date_to.isoformat(),
        "status": stay.status,
        "source": stay.source,
        "score": stay.score,
        "reason": localize_reason(stay.reason),
        "rules_applied": localize_rules(stay.rules_applied),
        "contested": bool((stay.reason or {}).get("contested")),
        "import_batch": stay.import_batch_id,
        "confirmed_by": stay.confirmed_by_id,
        "confirmed_at": stay.confirmed_at.isoformat() if stay.confirmed_at else None,
    }


def short_stay_dict(stay: Stay | None) -> dict | None:
    if stay is None:
        return None
    return {
        "id": stay.id,
        "status": stay.status,
        "date_from": stay.date_from.isoformat(),
        "date_to": stay.date_to.isoformat(),
        "person": stay_person(stay),
    }


def decision_dict(d: PendingDecision) -> dict:
    return {
        "id": d.id,
        "kind": d.kind,
        "person": employee_person(d.employee) if d.employee_id else guest_person(d.guest_booking),
        "camp_id": d.camp_id,
        "date_from": d.date_from.isoformat() if d.date_from else None,
        "date_to": d.date_to.isoformat() if d.date_to else None,
        "rule_code": d.rule_code,
        "reason": localize_reason(d.reason),
        "created_at": d.created_at.isoformat() if d.created_at else None,
        "import_batch": d.import_batch_id,
        "resolved_at": d.resolved_at.isoformat() if d.resolved_at else None,
        "resolution": d.resolution,
    }


def guest_booking_dict(g: GuestBooking, stay: Stay | None = None) -> dict:
    return {
        "id": g.id,
        "external_id": g.external_id,
        "full_name": g.full_name,
        "sex": g.sex,
        "organization": g.organization,
        "purpose": g.purpose,
        "date_from": g.date_from.isoformat(),
        "date_to": g.date_to.isoformat(),
        "email": g.email,
        "camp": g.camp_id,
        "status": g.status,
        "block_reason": localize_reason(g.block_reason),
        "stay": stay_dict(stay),
    }


def bed_short_dict(bed: Bed) -> dict:
    room = bed.room
    return {"id": bed.id, "code": bed.code, "number": bed.number, "room_id": room.id, "room_code": room.code,
            "building_code": room.floor.building.code, "camp_id": room.floor.building.camp_id,
            "is_assigned": bed.is_assigned}


# ---------------------------------------------------------------------------
# Input serializers
# ---------------------------------------------------------------------------
class PersonRefSerializer(serializers.Serializer):
    type = serializers.ChoiceField(choices=["employee", "guest"])
    id = serializers.IntegerField()


class CheckInput(serializers.Serializer):
    person = PersonRefSerializer()
    bed_id = serializers.IntegerField()
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    stay_id = serializers.IntegerField(required=False, allow_null=True)

    def validate(self, attrs):
        if attrs["date_to"] <= attrs["date_from"]:
            raise serializers.ValidationError({"date_to": "date_to must be after date_from"})
        return attrs


class AssignInput(CheckInput):
    reason = serializers.CharField(required=False, allow_blank=True, default="")
    stay_id = None


class MoveInput(serializers.Serializer):
    stay_id = serializers.IntegerField()
    bed_id = serializers.IntegerField()
    date_from = serializers.DateField(required=False, allow_null=True)
    reason = serializers.CharField(required=False, allow_blank=True, default="")


class ConfirmBulkInput(serializers.Serializer):
    ids = serializers.ListField(child=serializers.IntegerField(), required=False, allow_null=True)
    import_batch = serializers.IntegerField(required=False, allow_null=True)
    camp = serializers.IntegerField(required=False, allow_null=True)


class CheckoutInput(serializers.Serializer):
    date = serializers.DateField()
    reason = serializers.CharField(required=False, allow_blank=True, default="")


class ExtendInput(serializers.Serializer):
    date_to = serializers.DateField()
    reason = serializers.CharField(required=False, allow_blank=True, default="")


class ReasonInput(serializers.Serializer):
    reason = serializers.CharField(required=False, allow_blank=True, default="")


class ResolveInput(serializers.Serializer):
    resolution = serializers.CharField(required=False, allow_blank=True, default="")


class CandidatesQuery(serializers.Serializer):
    person_type = serializers.ChoiceField(choices=["employee", "guest"], default="employee")
    person_id = serializers.IntegerField()
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    floor = serializers.IntegerField(required=False)
    camp = serializers.IntegerField(required=False)

    def validate(self, attrs):
        if attrs["date_to"] <= attrs["date_from"]:
            raise serializers.ValidationError({"date_to": "date_to must be after date_from"})
        return attrs


class RuleConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = RuleConfig
        fields = ["code", "enabled", "is_hard", "weight", "params"]
        read_only_fields = ["code"]


class GuestBookingInput(serializers.ModelSerializer):
    class Meta:
        model = GuestBooking
        fields = ["external_id", "full_name", "sex", "organization", "purpose", "date_from", "date_to", "email", "camp"]
        extra_kwargs = {"external_id": {"required": False}}

    def validate_sex(self, value):
        value = (value or "").upper()
        mapping = {"М": "M", "Ж": "F"}
        value = mapping.get(value, value)
        if value not in ("M", "F"):
            raise serializers.ValidationError("M|F")
        return value

    def validate(self, attrs):
        df = attrs.get("date_from", getattr(self.instance, "date_from", None))
        dt = attrs.get("date_to", getattr(self.instance, "date_to", None))
        if df and dt and dt <= df:
            raise serializers.ValidationError({"date_to": "date_to must be after date_from"})
        return attrs


class GuestAssignInput(serializers.Serializer):
    bed_id = serializers.IntegerField()
    camp = serializers.IntegerField(required=False, allow_null=True)
    reason = serializers.CharField(required=False, allow_blank=True, default="")


class GuestGroupInput(serializers.Serializer):
    booking_ids = serializers.ListField(child=serializers.IntegerField(), min_length=1)
    camp = serializers.IntegerField()
    bed_ids = serializers.ListField(child=serializers.IntegerField(), required=False, allow_null=True)
