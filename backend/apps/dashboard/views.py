from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Role
from apps.core.permissions import roles

from . import services

VIEWERS = roles(Role.SUPERADMIN, Role.COMMANDANT, Role.HR, Role.SPORT_ADMIN)


class DashboardView(APIView):
    permission_classes = [VIEWERS]

    def get(self, request):
        return Response(services.build_dashboard(request.user, request.query_params))


class SearchView(APIView):
    permission_classes = [VIEWERS]

    def get(self, request):
        return Response(services.search(request.user, request.query_params.get("q", "")))
