from django.http import HttpResponse
from rest_framework import viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Role
from apps.core.permissions import roles

from . import services
from .models import ExportTemplate
from .serializers import ExportRequestSerializer, ExportTemplateSerializer

EXPORTERS = roles(Role.SUPERADMIN, Role.COMMANDANT, Role.HR, Role.SPORT_ADMIN)


class ReportsView(APIView):
    permission_classes = [EXPORTERS]

    def get(self, request):
        return Response(services.list_reports())


class ExportView(APIView):
    permission_classes = [EXPORTERS]

    def post(self, request):
        ser = ExportRequestSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        content, content_type, filename = services.generate_export(request.user, d["report"], d.get("fields"), d["format"], d["filters"])
        response = HttpResponse(content, content_type=content_type)
        response["Content-Disposition"] = f'attachment; filename="{filename}"'
        response["Access-Control-Expose-Headers"] = "Content-Disposition"
        return response


class ExportTemplateViewSet(viewsets.ModelViewSet):
    """Templates are private to their owner."""

    permission_classes = [EXPORTERS]
    serializer_class = ExportTemplateSerializer
    filter_backends: list = []

    def get_queryset(self):
        return ExportTemplate.objects.filter(owner=self.request.user)

    def perform_create(self, serializer):
        serializer.instance = services.save_template(self.request.user, None, dict(serializer.validated_data))

    def perform_update(self, serializer):
        serializer.instance = services.save_template(self.request.user, serializer.instance, dict(serializer.validated_data))

    def perform_destroy(self, instance):
        services.delete_template(self.request.user, instance)
