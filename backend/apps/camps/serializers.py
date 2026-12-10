from rest_framework import serializers

from .models import Bed, Building, BuildingDepartment, Camp, Floor, Room


class CampSerializer(serializers.ModelSerializer):
    class Meta:
        model = Camp
        fields = ["id", "name", "code", "shift_warning_minutes", "noshow_block_count", "noshow_block_days"]


class BuildingSerializer(serializers.ModelSerializer):
    class Meta:
        model = Building
        fields = ["id", "camp", "code", "name", "purpose", "is_guest_default"]


class FloorSerializer(serializers.ModelSerializer):
    class Meta:
        model = Floor
        fields = ["id", "building", "number", "is_female"]


class RoomSerializer(serializers.ModelSerializer):
    beds_count = serializers.SerializerMethodField()

    class Meta:
        model = Room
        fields = ["id", "floor", "code", "capacity", "status", "plan_x", "plan_y", "plan_side", "beds_count"]
        read_only_fields = ["status", "plan_x", "plan_y", "plan_side"]

    def get_beds_count(self, obj):
        return obj.beds_total if hasattr(obj, "beds_total") else obj.beds.count()


class RoomPositionSerializer(serializers.Serializer):
    plan_x = serializers.IntegerField(allow_null=True)
    plan_y = serializers.IntegerField(allow_null=True)
    plan_side = serializers.ChoiceField(choices=["top", "bottom", ""], required=False, allow_blank=True, default="")


class RoomStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=["active", "repair"])
    reason = serializers.CharField(required=False, allow_blank=True, default="")


class BedStatusSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=["active", "repair", "broken"])
    reason = serializers.CharField(required=False, allow_blank=True, default="")


class BedSerializer(serializers.ModelSerializer):
    class Meta:
        model = Bed
        fields = ["id", "room", "code", "number", "partner_a", "partner_b", "status"]
        read_only_fields = ["code", "number", "status"]
        extra_kwargs = {"room": {"required": True}}


class BuildingDepartmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = BuildingDepartment
        fields = ["id", "building", "department", "category", "shift", "sex", "is_guest"]
