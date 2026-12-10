from rest_framework.views import APIView

from apps.accounts.models import Role
from apps.core.pagination import paginate_many
from apps.core.permissions import roles

from .services import audit_dicts, audit_queryset


class AuditListView(APIView):
    """Read-only journal. Writes are impossible: the model forbids update and delete."""

    permission_classes = [roles(Role.SUPERADMIN, Role.COMMANDANT)]

    def get(self, request):
        return paginate_many(request, audit_queryset(request.user, request.query_params), audit_dicts)
