from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.permissions import roles

from . import services
from .models import Role, UnknownLoginAttempt


class AuthConfigView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response(services.auth_config())


class DemoLoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        data = services.demo_login(request.data.get("username"), request.data.get("role"))
        return Response(data)


class DemoUsersView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response(services.list_demo_users())


class GoogleLoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        return Response(services.google_login(request.data.get("credential", "")))


class GuestLoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        return Response(services.guest_login(request.data.get("booking_id", ""), request.data.get("code", "")))


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(services.serialize_me(request.user))


class LogoutView(APIView):
    """Stateless JWT: the client drops its tokens. Nothing to blacklist (A4 keeps the refresh valid for 7 days)."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        return Response(status=status.HTTP_204_NO_CONTENT)


def _attempt(a: UnknownLoginAttempt) -> dict:
    return {"id": a.pk, "email": a.email, "full_name": a.full_name, "attempted_at": a.attempted_at, "resolved": a.resolved}


class UnknownLoginsView(APIView):
    permission_classes = [roles(Role.SUPERADMIN, Role.HR)]

    def get(self, request):
        qs = UnknownLoginAttempt.objects.all()
        if request.query_params.get("resolved") in ("0", "false"):
            qs = qs.filter(resolved=False)
        return Response([_attempt(a) for a in qs[:200]])


class UnknownLoginResolveView(APIView):
    permission_classes = [roles(Role.SUPERADMIN, Role.HR)]

    def post(self, request, pk):
        attempt = services.resolve_unknown_login(request.user, pk, request.data.get("employee"))
        return Response(_attempt(attempt))


class UsersView(APIView):
    """GET users?role=instructor — for admin pickers (sport admin assigns instructors)."""

    permission_classes = [roles(Role.SUPERADMIN, Role.SPORT_ADMIN, Role.HR)]

    def get(self, request):
        from .services import list_users

        return Response(list_users(request.query_params.get("role")))
