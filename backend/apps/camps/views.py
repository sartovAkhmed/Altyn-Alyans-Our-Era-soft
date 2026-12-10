from django.db.models import Count
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.accounts.models import Role
from apps.core.permissions import camp_scope, filter_by_camp, roles

from . import services
from .models import Bed, Building, BuildingDepartment, Camp, Floor, Room
from .serializers import (
    BedSerializer,
    BedStatusSerializer,
    BuildingDepartmentSerializer,
    BuildingSerializer,
    CampSerializer,
    FloorSerializer,
    RoomPositionSerializer,
    RoomSerializer,
    RoomStatusSerializer,
)

WRITE = (Role.SUPERADMIN, Role.COMMANDANT)
READ = (Role.SUPERADMIN, Role.COMMANDANT, Role.HR, Role.SPORT_ADMIN)


class StructureViewSet(viewsets.ModelViewSet):
    """Thin CRUD: reads are scoped by camp (A6), every write goes through services."""

    permission_classes = [roles(*WRITE, read=READ)]
    model = None
    camp_path = "camp"
    filter_params: dict = {}  # query param -> ORM lookup
    filter_backends: list = []

    def get_queryset(self):
        qs = filter_by_camp(self.model.objects.all(), self.request.user, self.camp_path)
        for param, lookup in self.filter_params.items():
            value = self.request.query_params.get(param)
            if value:
                qs = qs.filter(**{lookup: value})
        return qs

    def perform_create(self, serializer):
        serializer.instance = services.create_entity(self.request.user, self.model, dict(serializer.validated_data))

    def perform_update(self, serializer):
        serializer.instance = services.update_entity(self.request.user, serializer.instance, dict(serializer.validated_data))

    def perform_destroy(self, instance):
        services.delete_entity(self.request.user, instance)


class CampViewSet(StructureViewSet):
    model = Camp
    serializer_class = CampSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        ids = camp_scope(self.request.user)
        return Camp.objects.all() if ids is None else Camp.objects.filter(pk__in=ids)

    def check_permissions(self, request):
        super().check_permissions(request)
        if request.method not in ("GET", "HEAD", "OPTIONS") and request.user.role not in WRITE:
            self.permission_denied(request)


class BuildingViewSet(StructureViewSet):
    model = Building
    serializer_class = BuildingSerializer
    filter_params = {"camp": "camp_id"}


class FloorViewSet(StructureViewSet):
    model = Floor
    serializer_class = FloorSerializer
    camp_path = "building__camp"
    filter_params = {"building": "building_id", "camp": "building__camp_id"}


class RoomViewSet(StructureViewSet):
    model = Room
    serializer_class = RoomSerializer
    camp_path = "floor__building__camp"
    filter_params = {"floor": "floor_id", "building": "floor__building_id", "camp": "floor__building__camp_id", "status": "status", "code": "code"}

    def get_queryset(self):
        return super().get_queryset().annotate(beds_total=Count("beds"))

    def _fresh(self, room):
        return RoomSerializer(self.get_queryset().get(pk=room.pk)).data

    @action(detail=True, methods=["patch"], url_path="position")
    def position(self, request, pk=None):
        room = self.get_object()
        ser = RoomPositionSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        services.set_room_position(request.user, room, d["plan_x"], d["plan_y"], d.get("plan_side", ""))
        return Response(self._fresh(room))

    @action(detail=True, methods=["post"], url_path="set-status")
    def set_status(self, request, pk=None):
        room = self.get_object()
        ser = RoomStatusSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        services.set_room_status(request.user, room, ser.validated_data["status"], ser.validated_data["reason"])
        return Response(self._fresh(room))


class BedViewSet(StructureViewSet):
    model = Bed
    serializer_class = BedSerializer
    camp_path = "room__floor__building__camp"
    filter_params = {
        "room": "room_id", "floor": "room__floor_id", "building": "room__floor__building_id", "code": "code",
        "camp": "room__floor__building__camp_id",
    }

    def perform_create(self, serializer):
        data = dict(serializer.validated_data)
        serializer.instance = services.create_bed(self.request.user, data.pop("room"), data)

    def perform_destroy(self, instance):
        services.delete_bed(self.request.user, instance)

    @action(detail=True, methods=["post"], url_path="set-status")
    def set_status(self, request, pk=None):
        bed = self.get_object()
        ser = BedStatusSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        bed = services.set_bed_status(request.user, bed, ser.validated_data["status"], ser.validated_data["reason"])
        return Response(BedSerializer(bed).data)


class BuildingDepartmentViewSet(StructureViewSet):
    model = BuildingDepartment
    serializer_class = BuildingDepartmentSerializer
    camp_path = "building__camp"
    filter_params = {"building": "building_id", "camp": "building__camp_id"}


