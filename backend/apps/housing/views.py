"""Housing API (docs/API.md: floors/{id}/map, Расселение, Гости, my/bed). Views only validate, scope and delegate."""

from datetime import date, timedelta

from django.db.models import Q
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import ViewSet

from apps.accounts.models import Role
from apps.camps.models import Bed, Floor
from apps.core.exceptions import ServiceError
from apps.core.pagination import paginate
from apps.core.permissions import can_access_camp, filter_by_camp, roles

from . import serializers as ser
from . import services
from .models import GuestBooking, PendingDecision, RuleConfig

HOUSING_ROLES = (Role.SUPERADMIN, Role.COMMANDANT)
READ_ROLES = (Role.HR,)
HousingPermission = roles(*HOUSING_ROLES, read=READ_ROLES)
STAY_CAMP = "bed__room__floor__building__camp"


def _date_param(request, name, default=None):
    value = request.query_params.get(name)
    if not value:
        return default
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise ServiceError(f"{name}: YYYY-MM-DD", code="invalid_date")


def _int_param(request, name):
    value = request.query_params.get(name)
    if value in (None, ""):
        return None
    try:
        return int(value)
    except ValueError:
        raise ServiceError(f"{name}: integer", code="invalid")


def _assert_camp(user, camp_id):
    if camp_id is not None and not can_access_camp(user, camp_id):
        raise Http404


def _scoped_stays(request):
    return filter_by_camp(services.stay_queryset(), request.user, STAY_CAMP)


def _scoped_bed(request, bed_id) -> Bed:
    bed = get_object_or_404(services.bed_queryset(), pk=bed_id)
    _assert_camp(request.user, services.camp_of_bed(bed))
    return bed


def _person_ref(request, ptype, pid, camp_id=None):
    ref = services.resolve_person(ptype, pid, camp_id=camp_id)
    if ref.employee is not None:
        _assert_camp(request.user, ref.employee.camp_id)
    elif ref.guest is not None and ref.guest.camp_id is not None and camp_id is None:
        _assert_camp(request.user, ref.guest.camp_id)
    return ref


# ---------------------------------------------------------------------------
class StayViewSet(ViewSet):
    permission_classes = [HousingPermission]

    def list(self, request):
        qs = _scoped_stays(request)
        on = _date_param(request, "date")
        if on:
            qs = qs.filter(date_from__lte=on, date_to__gt=on)
        camp = _int_param(request, "camp")
        if camp:
            qs = qs.filter(**{f"{STAY_CAMP}_id": camp})
        building = _int_param(request, "building")
        if building:
            qs = qs.filter(bed__room__floor__building_id=building)
        st = request.query_params.get("status")
        if st:
            qs = qs.filter(status__in=st.split(","))
        else:
            qs = qs.exclude(status="cancelled")
        batch = _int_param(request, "import_batch")
        if batch:
            qs = qs.filter(import_batch_id=batch)
        person = request.query_params.get("person")
        if person:
            if ":" in person:
                ptype, pid = person.split(":", 1)
                qs = qs.filter(**({"employee_id": pid} if ptype == "employee" else {"guest_booking_id": pid}))
            else:
                qs = qs.filter(Q(employee__full_name__icontains=person) | Q(employee__tab_number=person)
                               | Q(guest_booking__full_name__icontains=person) | Q(guest_booking__external_id=person))
        if request.query_params.get("contested") in ("1", "true"):
            qs = qs.filter(reason__contested=True)
        return paginate(request, qs.order_by("date_from", "bed__code", "id"), ser.stay_dict)

    def retrieve(self, request, pk=None):
        return Response(ser.stay_dict(get_object_or_404(_scoped_stays(request), pk=pk)))

    @action(detail=True, methods=["post"])
    def confirm(self, request, pk=None):
        stay = get_object_or_404(_scoped_stays(request), pk=pk)
        return Response(ser.stay_dict(services.confirm_stay(stay, request.user)))

    @action(detail=False, methods=["post"], url_path="confirm-bulk")
    def confirm_bulk(self, request):
        data = ser.ConfirmBulkInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        _assert_camp(request.user, v.get("camp"))
        n = services.confirm_bulk(_scoped_stays(request), request.user, ids=v.get("ids"),
                                  import_batch=v.get("import_batch"), camp=v.get("camp"))
        return Response({"confirmed": n})

    @action(detail=False, methods=["post"])
    def check(self, request):
        data = ser.CheckInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        bed = _scoped_bed(request, v["bed_id"])
        ref = _person_ref(request, v["person"]["type"], v["person"]["id"], camp_id=services.camp_of_bed(bed)
                          if v["person"]["type"] == "guest" else None)
        return Response(services.check(ref, bed, v["date_from"], v["date_to"], stay_id=v.get("stay_id")))

    @action(detail=False, methods=["post"])
    def move(self, request):
        data = ser.MoveInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        stay = get_object_or_404(_scoped_stays(request), pk=v["stay_id"])
        bed = _scoped_bed(request, v["bed_id"])
        return Response(ser.stay_dict(services.move(stay, bed, request.user, date_from=v.get("date_from"),
                                                    reason=v.get("reason", ""))))

    @action(detail=False, methods=["post"])
    def assign(self, request):
        data = ser.AssignInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        bed = _scoped_bed(request, v["bed_id"])
        ref = _person_ref(request, v["person"]["type"], v["person"]["id"], camp_id=services.camp_of_bed(bed)
                          if v["person"]["type"] == "guest" else None)
        stay = services.assign(ref, bed, v["date_from"], v["date_to"], request.user, reason=v.get("reason", ""))
        return Response(ser.stay_dict(stay), status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def checkout(self, request, pk=None):
        stay = get_object_or_404(_scoped_stays(request), pk=pk)
        data = ser.CheckoutInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        return Response(ser.stay_dict(services.checkout(stay, v["date"], request.user, v.get("reason", ""))))

    @action(detail=True, methods=["post"])
    def extend(self, request, pk=None):
        stay = get_object_or_404(_scoped_stays(request), pk=pk)
        data = ser.ExtendInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        return Response(ser.stay_dict(services.extend(stay, v["date_to"], request.user, v.get("reason", ""))))

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        stay = get_object_or_404(_scoped_stays(request), pk=pk)
        data = ser.ReasonInput(data=request.data)
        data.is_valid(raise_exception=True)
        return Response(ser.stay_dict(services.cancel(stay, request.user, data.validated_data.get("reason", ""))))


class CandidatesView(APIView):
    """GET candidates?person_type=&person_id=&date_from=&date_to=&floor= and beds/{id}/candidates-for."""

    permission_classes = [HousingPermission]

    def get(self, request, bed_id=None):
        q = ser.CandidatesQuery(data=request.query_params)
        q.is_valid(raise_exception=True)
        v = q.validated_data
        camp = v.get("camp")
        floor_id = v.get("floor")
        if bed_id is not None:
            bed = _scoped_bed(request, bed_id)
            camp = services.camp_of_bed(bed)
        elif floor_id:
            floor = get_object_or_404(Floor.objects.select_related("building"), pk=floor_id)
            camp = floor.building.camp_id
        _assert_camp(request.user, camp)
        ref = _person_ref(request, v["person_type"], v["person_id"], camp_id=camp if v["person_type"] == "guest" else None)
        if camp is None and ref.person.camp_id is None:
            camp = services.default_guest_camp_id()
        _assert_camp(request.user, camp or ref.person.camp_id)
        return Response(services.candidates(ref, v["date_from"], v["date_to"], floor_id=floor_id, camp_id=camp,
                                            bed_id=bed_id))


class BedCardView(APIView):
    permission_classes = [HousingPermission]

    def get(self, request, bed_id):
        bed = _scoped_bed(request, bed_id)
        on = _date_param(request, "date", services.today())
        return Response(services.bed_card(bed, on))


class FloorMapView(APIView):
    permission_classes = [HousingPermission]

    def get(self, request, floor_id):
        floor = get_object_or_404(Floor.objects.select_related("building"), pk=floor_id)
        _assert_camp(request.user, floor.building.camp_id)
        on = _date_param(request, "date", services.today())
        return Response(services.floor_map(floor, on))


class TimelineView(APIView):
    permission_classes = [HousingPermission]

    def get(self, request):
        d_from = _date_param(request, "from", services.today())
        d_to = _date_param(request, "to", d_from + timedelta(days=30))
        if d_to <= d_from:
            raise ServiceError("to > from", code="invalid_date")
        if (d_to - d_from).days > 366:
            raise ServiceError("max 366 days", code="invalid_range")
        camp = _int_param(request, "camp")
        _assert_camp(request.user, camp)
        from apps.core.permissions import camp_scope

        scope = camp_scope(request.user)
        camp_ids = [camp] if camp else scope
        return Response(services.timeline(camp_ids, d_from, d_to, building_id=_int_param(request, "building")))


class PendingDecisionViewSet(ViewSet):
    permission_classes = [HousingPermission]

    def _qs(self, request):
        qs = PendingDecision.objects.select_related("employee__department", "guest_booking")
        return filter_by_camp(qs, request.user, "camp")

    def list(self, request):
        qs = self._qs(request)
        camp = _int_param(request, "camp")
        if camp:
            qs = qs.filter(camp_id=camp)
        kind = request.query_params.get("kind")
        if kind:
            qs = qs.filter(kind__in=kind.split(","))
        resolved = request.query_params.get("resolved", "false").lower()
        if resolved in ("false", "0"):
            qs = qs.filter(resolved_at__isnull=True)
        elif resolved in ("true", "1"):
            qs = qs.filter(resolved_at__isnull=False)
        batch = _int_param(request, "import_batch")
        if batch:
            qs = qs.filter(import_batch_id=batch)
        return Response([ser.decision_dict(d) for d in qs.order_by("date_from", "id")])

    def retrieve(self, request, pk=None):
        return Response(ser.decision_dict(get_object_or_404(self._qs(request), pk=pk)))

    @action(detail=True, methods=["post"])
    def resolve(self, request, pk=None):
        d = get_object_or_404(self._qs(request), pk=pk)
        data = ser.ResolveInput(data=request.data)
        data.is_valid(raise_exception=True)
        return Response(ser.decision_dict(services.resolve_decision(d, data.validated_data["resolution"], request.user)))


class RuleViewSet(ViewSet):
    lookup_field = "code"

    def get_permissions(self):
        if self.request.method in ("GET", "HEAD", "OPTIONS"):
            return [roles(Role.SUPERADMIN, Role.COMMANDANT)()]
        return [roles(Role.SUPERADMIN)()]

    def list(self, request):
        return Response(ser.RuleConfigSerializer(RuleConfig.objects.all(), many=True).data)

    def retrieve(self, request, code=None):
        return Response(ser.RuleConfigSerializer(get_object_or_404(RuleConfig, code=code)).data)

    def partial_update(self, request, code=None):
        rule = get_object_or_404(RuleConfig, code=code)
        data = ser.RuleConfigSerializer(rule, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        return Response(ser.RuleConfigSerializer(services.update_rule(rule, data.validated_data, request.user)).data)


# ---------------------------------------------------------------------------
class GuestBookingViewSet(ViewSet):
    permission_classes = [HousingPermission]

    def _qs(self, request):
        qs = GuestBooking.objects.all()
        from apps.core.permissions import camp_scope

        scope = camp_scope(request.user)
        if scope is not None:
            # Unassigned bookings (no camp yet) are visible to commandants: they choose the camp (Q3).
            qs = qs.filter(Q(camp_id__in=scope) | Q(camp__isnull=True))
        return qs

    def _active_stay(self, g):
        return services.stay_queryset().filter(guest_booking=g).exclude(status="cancelled").order_by("-date_from").first()

    def list(self, request):
        qs = self._qs(request)
        st = request.query_params.get("status")
        if st:
            qs = qs.filter(status__in=st.split(","))
        on = _date_param(request, "date")
        if on:
            qs = qs.filter(date_from__lte=on, date_to__gt=on)
        org = request.query_params.get("organization")
        if org:
            qs = qs.filter(organization__icontains=org)
        camp = _int_param(request, "camp")
        if camp:
            qs = qs.filter(camp_id=camp)
        stays = {}
        for s in services.stay_queryset().filter(guest_booking__in=qs).exclude(status="cancelled").order_by("date_from"):
            stays[s.guest_booking_id] = s
        return Response([ser.guest_booking_dict(g, stays.get(g.id)) for g in qs])

    def retrieve(self, request, pk=None):
        g = get_object_or_404(self._qs(request), pk=pk)
        return Response(ser.guest_booking_dict(g, self._active_stay(g)))

    def create(self, request):
        data = ser.GuestBookingInput(data=request.data)
        data.is_valid(raise_exception=True)
        camp = data.validated_data.get("camp")
        _assert_camp(request.user, camp.id if camp else None)
        g = services.create_guest_booking(dict(data.validated_data), request.user)
        return Response(ser.guest_booking_dict(g), status=status.HTTP_201_CREATED)

    def partial_update(self, request, pk=None):
        g = get_object_or_404(self._qs(request), pk=pk)
        data = ser.GuestBookingInput(g, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        camp = data.validated_data.get("camp")
        _assert_camp(request.user, camp.id if camp else None)
        g = services.update_guest_booking(g, dict(data.validated_data), request.user)
        return Response(ser.guest_booking_dict(g, self._active_stay(g)))

    update = partial_update

    def destroy(self, request, pk=None):
        g = get_object_or_404(self._qs(request), pk=pk)
        services.cancel_guest_booking(g, request.user, request.data.get("reason", "") if hasattr(request, "data") else "")
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["get"])
    def options(self, request, pk=None):
        g = get_object_or_404(self._qs(request), pk=pk)
        camp = _int_param(request, "camp") or g.camp_id or services.default_guest_camp_id()
        _assert_camp(request.user, camp)
        return Response(services.guest_options(g, camp))

    @action(detail=True, methods=["post"])
    def assign(self, request, pk=None):
        g = get_object_or_404(self._qs(request), pk=pk)
        data = ser.GuestAssignInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        bed = _scoped_bed(request, v["bed_id"])
        stay = services.guest_assign(g, bed, request.user, camp_id=v.get("camp"), reason=v.get("reason", ""))
        return Response(ser.stay_dict(stay), status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["post"], url_path="assign-group")
    def assign_group(self, request):
        data = ser.GuestGroupInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        _assert_camp(request.user, v["camp"])
        bookings = list(self._qs(request).filter(id__in=v["booking_ids"]))
        if len(bookings) != len(set(v["booking_ids"])):
            raise Http404
        stays = services.guest_assign_group(bookings, v["camp"], request.user, bed_ids=v.get("bed_ids"))
        return Response({"stays": [ser.stay_dict(s) for s in stays]}, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["get"])
    def shortage(self, request):
        d_from = _date_param(request, "from", services.today())
        d_to = _date_param(request, "to", d_from + timedelta(days=30))
        if d_to <= d_from:
            raise ServiceError("to > from", code="invalid_date")
        camp = _int_param(request, "camp") or services.default_guest_camp_id()
        _assert_camp(request.user, camp)
        return Response(services.guest_shortage(d_from, d_to, camp))

    @action(detail=False, methods=["post"], url_path="refresh-blocking")
    def refresh_blocking(self, request):
        camp = request.data.get("camp") or services.default_guest_camp_id()
        _assert_camp(request.user, camp)
        return Response(services.refresh_guest_blocking(camp, request.user))

    @action(detail=True, methods=["post"], url_path="reissue-code")
    def reissue_code(self, request, pk=None):
        g = get_object_or_404(self._qs(request), pk=pk)
        return Response({"code": services.reissue_guest_code(g, request.user)})


class MyBedView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        on = _date_param(request, "date", services.today())
        return Response(services.my_bed(request.user, on))


class MyFloorView(APIView):
    """Anonymized floor of the current user's bed (3D "My bed")."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        on = _date_param(request, "date", services.today())
        data = services.my_floor(request.user, on)
        return Response(data if data is not None else {"floor": None, "rooms": [], "my_bed_id": None, "my_room_id": None})
