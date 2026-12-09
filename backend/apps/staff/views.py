from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import Role
from apps.core.pagination import paginate
from apps.core.permissions import roles

from . import services
from .models import Department
from .serializers import DepartmentSerializer, EmployeeInputSerializer, employee_dict

READ_ROLES = roles(Role.SUPERADMIN, Role.COMMANDANT, Role.HR, Role.SPORT_ADMIN)
WRITE_ROLES = roles(Role.SUPERADMIN, Role.COMMANDANT, Role.HR)


def _one(request, pk):
    return get_object_or_404(services.employees_queryset(request.user), pk=pk)


def _body(request, employee, warnings, code=status.HTTP_200_OK):
    data = employee_dict(_one(request, employee.pk))
    data["warnings"] = warnings
    return Response(data, status=code)


class EmployeeListView(APIView):
    def get_permissions(self):
        return [(READ_ROLES if self.request.method == "GET" else WRITE_ROLES)()]

    def get(self, request):
        qs = services.employees_queryset(request.user, request.query_params)
        return paginate(request, qs, employee_dict)

    def post(self, request):
        ser = EmployeeInputSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        employee, warnings = services.create_employee(request.user, ser.validated_data)
        return _body(request, employee, warnings, status.HTTP_201_CREATED)


class EmployeeDetailView(APIView):
    def get_permissions(self):
        return [(READ_ROLES if self.request.method == "GET" else WRITE_ROLES)()]

    def get(self, request, pk):
        return Response(employee_dict(_one(request, pk)))

    def patch(self, request, pk):
        employee = _one(request, pk)
        ser = EmployeeInputSerializer(employee, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        employee, warnings = services.update_employee(request.user, employee, ser.validated_data)
        return _body(request, employee, warnings)

    put = patch


class EmployeeDeactivateView(APIView):
    permission_classes = [WRITE_ROLES]

    def post(self, request, pk):
        employee = _one(request, pk)
        services.deactivate_employee(request.user, employee, request.data.get("reason", ""))
        return _body(request, employee, [])


class EmployeeLinkEmailView(APIView):
    permission_classes = [WRITE_ROLES]

    def post(self, request, pk):
        employee = _one(request, pk)
        services.link_email(request.user, employee.pk, request.data.get("email", ""))
        return _body(request, employee, [])


class DepartmentListView(APIView):
    permission_classes = [READ_ROLES]

    def get(self, request):
        return Response(DepartmentSerializer(Department.objects.all(), many=True).data)


