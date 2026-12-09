"""Import API: upload, history, batch with rows, row correction, apply."""

from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Role
from apps.core.exceptions import ServiceError
from apps.core.permissions import camp_scope, roles
from apps.housing.serializers import decision_dict, stay_dict

from . import serializers as ser
from . import services
from .models import ImportBatch

ImportPermission = roles(Role.SUPERADMIN, Role.COMMANDANT, Role.HR)
MAX_FILE_SIZE = 10 * 1024 * 1024


def _batches():
    return ImportBatch.objects.select_related("previous")


class ImportListView(APIView):
    permission_classes = [ImportPermission]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        qs = _batches()
        if request.query_params.get("shift_date"):
            qs = qs.filter(shift_date=request.query_params["shift_date"])
        if request.query_params.get("status"):
            qs = qs.filter(status__in=request.query_params["status"].split(","))
        return Response([ser.batch_dict(b) for b in qs])

    def post(self, request):
        data = ser.UploadInput(data=request.data)
        data.is_valid(raise_exception=True)
        f = data.validated_data["file"]
        if f.size > MAX_FILE_SIZE:
            raise ServiceError("file too large", code="file_too_large")
        batch = services.upload(f.name, f.read(), request.user)
        return Response(ser.batch_dict(batch), status=status.HTTP_201_CREATED)


class ImportDetailView(APIView):
    permission_classes = [ImportPermission]

    def get(self, request, pk):
        batch = get_object_or_404(_batches(), pk=pk)
        rows = services.rows_filter(services.batch_rows(batch), request.query_params.get("status"),
                                    request.query_params.get("sheet"))
        return Response(ser.batch_dict(batch, with_rows=True, rows=rows))


class ImportRowView(APIView):
    permission_classes = [ImportPermission]

    def patch(self, request, pk, row_id):
        batch = get_object_or_404(_batches(), pk=pk)
        row = get_object_or_404(batch.rows.all(), pk=row_id)
        data = ser.RowPatchInput(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        row = services.update_row(row, v.get("raw"), v.get("diff_choices"), request.user)
        return Response(ser.row_dict(row))


class ImportApplyView(APIView):
    permission_classes = [ImportPermission]

    def post(self, request, pk):
        batch = get_object_or_404(_batches(), pk=pk)
        result = services.apply_batch(batch, request.user, camp_ids=camp_scope(request.user))
        return Response({
            "stats": result["stats"],
            "proposals": [stay_dict(s) for s in result["proposals"]],
            "decisions": [decision_dict(d) for d in result["decisions"]],
        })
