"""Sports API (docs/API.md, section "Спорт"). Views only parse input, scope querysets and call services."""

from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils.dateparse import parse_date
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.response import Response

from apps.accounts.models import Role, User
from apps.core.permissions import roles

from . import serializers as sz
from . import services
from .models import ActivityType, Booking, Interest, ScheduleTemplate, Section, Session, SportObject

ALL_ROLES = tuple(Role.values)
SPORT_ADMINS = (Role.SUPERADMIN, Role.SPORT_ADMIN)
AdminWriteAllRead = roles(*SPORT_ADMINS, read=ALL_ROLES)
AdminOrInstructor = roles(*SPORT_ADMINS, Role.INSTRUCTOR)


def _date_param(request, name):
    value = request.query_params.get(name)
    return parse_date(value) if value else None


class AuditedModelViewSet(viewsets.ModelViewSet):
    """CRUD through services.save_entity / delete_entity (audit + rules)."""

    permission_classes = [AdminWriteAllRead]

    def perform_create(self, serializer):
        serializer.instance = services.save_entity(self.request.user, self.queryset.model, serializer.validated_data)

    def perform_update(self, serializer):
        serializer.instance = services.save_entity(self.request.user, self.queryset.model, serializer.validated_data,
                                                   instance=serializer.instance)

    def perform_destroy(self, instance):
        services.delete_entity(self.request.user, instance, reason=self.request.data.get("reason", "") if self.request.data else "")


class SportObjectViewSet(AuditedModelViewSet):
    queryset = SportObject.objects.all()
    serializer_class = sz.SportObjectSerializer

    def get_queryset(self):
        user = self.request.user
        qs = SportObject.objects.select_related("camp")
        if user.role == Role.INSTRUCTOR:
            return qs.filter(sections__instructor=user).distinct()
        ids = services.visible_camp_ids(user)
        if ids is not None:
            qs = qs.filter(camp_id__in=ids)
        camp = self.request.query_params.get("camp")
        return qs.filter(camp_id=camp) if camp else qs


class ActivityTypeViewSet(AuditedModelViewSet):
    queryset = ActivityType.objects.all()
    serializer_class = sz.ActivityTypeSerializer


class SectionViewSet(AuditedModelViewSet):
    queryset = Section.objects.all()
    serializer_class = sz.SectionSerializer

    def get_queryset(self):
        qs = services.scope_sections(Section.objects.select_related("sport_object", "activity_type", "instructor"),
                                     self.request.user)
        params = self.request.query_params
        if params.get("sport_object"):
            qs = qs.filter(sport_object_id=params["sport_object"])
        if params.get("camp"):
            qs = qs.filter(sport_object__camp_id=params["camp"])
        return qs

    @action(detail=True, methods=["post"], url_path="generate-sessions", permission_classes=[roles(*SPORT_ADMINS)])
    def generate_sessions(self, request, pk=None):
        section = self.get_object()
        if not services.can_admin_camp(request.user, section.sport_object.camp_id):
            raise PermissionDenied()
        s = sz.GenerateSessionsSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        created = services.generate_sessions(section, weeks=s.validated_data["weeks"],
                                             start_date=s.validated_data.get("start_date"), actor=request.user)
        return Response({"created": created})


class ScheduleTemplateViewSet(AuditedModelViewSet):
    queryset = ScheduleTemplate.objects.all()
    serializer_class = sz.ScheduleTemplateSerializer

    def get_queryset(self):
        qs = services.scope_sections(ScheduleTemplate.objects.select_related("section__sport_object"), self.request.user,
                                     prefix="section__")
        section = self.request.query_params.get("section")
        return qs.filter(section_id=section) if section else qs


class SessionViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = sz.SessionSerializer

    def get_queryset(self):
        qs = services.scope_sections(
            Session.objects.select_related("section__sport_object", "section__activity_type", "section__instructor"),
            self.request.user, prefix="section__",
        ).annotate(booked=Count("bookings", filter=Q(bookings__status__in=services.ACTIVE_STATUSES)))
        params = self.request.query_params
        if params.get("section"):
            qs = qs.filter(section_id=params["section"])
        if params.get("camp"):
            qs = qs.filter(section__sport_object__camp_id=params["camp"])
        d_from, d_to = _date_param(self.request, "from"), _date_param(self.request, "to")
        if d_from:
            qs = qs.filter(starts_at__gte=services.day_bounds(d_from, d_from)[0])
        if d_to:
            qs = qs.filter(starts_at__lt=services.day_bounds(d_to, d_to)[1])
        return qs.order_by("starts_at")

    def get_serializer_class(self):
        return sz.SessionDetailSerializer if self.action == "retrieve" else sz.SessionSerializer

    def partial_update(self, request, pk=None):
        if not services.is_sport_admin(request.user):
            raise PermissionDenied()
        session = self.get_object()
        s = sz.SessionUpdateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        session, affected = services.update_session(session.pk, request.user, **s.validated_data)
        session = self.get_queryset().get(pk=session.pk)
        return Response({"session": sz.SessionDetailSerializer(session).data,
                         "affected": sz.BookingSerializer(affected, many=True).data})

    @action(detail=False, methods=["get"])
    def available(self, request):
        s = sz.AvailableQuerySerializer(data=request.query_params)
        s.is_valid(raise_exception=True)
        items = services.available_sessions(request.user, s.validated_data.get("date_from"), s.validated_data.get("date_to"))
        return Response([sz.available_item(i) for i in items])

    def _staff_session(self, request):
        session = self.get_object()
        if not services.can_staff_session(request.user, session):
            raise NotFound()
        return session

    @action(detail=True, methods=["get"], permission_classes=[AdminOrInstructor])
    def roster(self, request, pk=None):
        session = self._staff_session(request)
        return Response({"session": sz.SessionSerializer(session).data, **services.roster(session)})

    @action(detail=True, methods=["post"], permission_classes=[AdminOrInstructor])
    def attendance(self, request, pk=None):
        session = self._staff_session(request)
        s = sz.AttendanceSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        updated = services.mark_attendance(session.pk, request.user, s.validated_data["items"], s.validated_data["reason"])
        return Response({"updated": sz.BookingSerializer(updated, many=True).data, **services.roster(session)})

    @action(detail=True, methods=["put"], url_path="layout", permission_classes=[AdminOrInstructor])
    def layout(self, request, pk=None):
        """SP20: per-session layout; dry_run returns the rule check only."""
        session = self._staff_session(request)
        s = sz.SessionLayoutSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        _session, check = services.set_session_layout(session.pk, request.user, layout=d["layout"], capacity=d["capacity"],
                                                      dry_run=d["dry_run"], reason=d["reason"])
        fresh = self.get_queryset().get(pk=session.pk)
        return Response({"session": sz.SessionDetailSerializer(fresh).data, "check": check, "saved": not d["dry_run"]})

    @action(detail=True, methods=["post"], url_path="team-name", permission_classes=[AdminOrInstructor])
    def team_name(self, request, pk=None):
        """SP19: rename a team that has players."""
        session = self._staff_session(request)
        s = sz.TeamNameSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        services.rename_team(session.pk, request.user, s.validated_data["team"], s.validated_data["name"])
        return Response(sz.SessionDetailSerializer(self.get_queryset().get(pk=session.pk)).data)

    @action(detail=True, methods=["post"], permission_classes=[roles(*SPORT_ADMINS)])
    def cancel(self, request, pk=None):
        session = self.get_object()
        s = sz.ReasonSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        services.cancel_session(session.pk, request.user, s.validated_data["reason"])
        return Response(sz.SessionSerializer(self.get_queryset().get(pk=session.pk)).data)


class BookingViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = sz.BookingSerializer

    def get_queryset(self):
        user = self.request.user
        qs = Booking.objects.select_related("session__section__sport_object", "session__section__activity_type")
        if services.is_sport_admin(user):
            ids = services.admin_camp_ids(user)
            if ids is not None:
                qs = qs.filter(session__section__sport_object__camp_id__in=ids)
        elif user.role == Role.INSTRUCTOR:
            qs = qs.filter(Q(session__section__instructor=user) | Q(user=user))
        else:
            qs = qs.filter(user=user)
        params = self.request.query_params
        if params.get("session"):
            qs = qs.filter(session_id=params["session"])
        if params.get("user"):
            qs = qs.filter(user_id=params["user"])
        if params.get("status"):
            qs = qs.filter(status=params["status"])
        return qs

    def create(self, request):
        s = sz.BookingCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        data = s.validated_data
        person = request.user
        if data.get("user") and data["user"] != request.user.pk:
            if not services.is_sport_admin(request.user):
                raise PermissionDenied()
            person = get_object_or_404(User, pk=data["user"])
        booking = services.book(person, data["session"], data["seat_code"], actor=request.user, reason=data["reason"],
                                team_name=data["team_name"])
        return Response(sz.BookingSerializer(booking).data, status=status.HTTP_201_CREATED)

    def destroy(self, request, pk=None):
        reason = request.data.get("reason", "") if request.data else ""
        booking = services.cancel_booking(pk, request.user, reason)
        return Response(sz.BookingSerializer(booking).data)

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        s = sz.ReasonSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        booking = services.cancel_booking(pk, request.user, s.validated_data["reason"])
        return Response(sz.BookingSerializer(booking).data)

    @action(detail=False, methods=["get"])
    def my(self, request):
        qs = (Booking.objects.filter(user=request.user)
              .select_related("session__section__sport_object", "session__section__activity_type")
              .order_by("-session__starts_at"))
        if request.query_params.get("active"):
            qs = qs.filter(status__in=services.ACTIVE_STATUSES)
        d_from = _date_param(request, "from")
        if d_from:
            qs = qs.filter(session__starts_at__gte=services.day_bounds(d_from, d_from)[0])
        return Response(sz.MyBookingSerializer(qs, many=True).data)

    @action(detail=False, methods=["post"])
    def recurring(self, request):
        s = sz.RecurringSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        result = services.book_recurring(request.user, d["section"], d["weekdays"], d.get("until"), d.get("template"),
                                         team_name=d["team_name"])
        return Response({"created": sz.BookingSerializer(result["created"], many=True).data, "failed": result["failed"]},
                        status=status.HTTP_200_OK)

    @action(detail=False, methods=["post"])
    def sync(self, request):
        s = sz.SyncSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        results = services.sync_offline(request.user, s.validated_data["items"])
        out = []
        for r in results:
            item = {k: v for k, v in r.items() if k != "booking"}
            if r.get("booking") is not None:
                item["booking"] = sz.BookingSerializer(r["booking"]).data
            out.append(item)
        return Response({"results": out})


class InterestViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    def get_queryset(self):
        return Interest.objects.filter(user=self.request.user)

    def list(self, request):
        return Response([{"id": i.pk, "session": i.session_id, "created_at": i.created_at} for i in self.get_queryset()])

    def create(self, request):
        s = sz.InterestCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        interest = services.add_interest(request.user, s.validated_data["session"])
        return Response({"id": interest.pk, "session": interest.session_id, "created_at": interest.created_at},
                        status=status.HTTP_201_CREATED)

    def destroy(self, request, pk=None):
        """`pk` is the session id: the person leaves the list of interested for that session."""
        services.remove_interest(request.user, pk)
        return Response(status=status.HTTP_204_NO_CONTENT)
