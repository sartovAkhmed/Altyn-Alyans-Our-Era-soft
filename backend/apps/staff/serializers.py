from rest_framework import serializers

from apps.camps.models import Camp

from .models import Category, Department, Employee, Sex, Shift


def person_dict(e: Employee) -> dict:
    """`Person` object from docs/API.md for an employee."""
    return {
        "type": "employee",
        "id": e.pk,
        "tab_number": e.tab_number,
        "external_id": None,
        "full_name": e.full_name,
        "sex": e.sex,
        "department": e.department.name if e.department_id else None,
        "position": e.position,
        "category": e.category,
        "shift": e.shift,
        "rotation_group": e.rotation_group,
        "camp_id": e.camp_id,
        "organization": None,
    }


def employee_dict(e: Employee) -> dict:
    data = person_dict(e)
    data.update(
        {
            "email": e.email,
            "is_active": e.is_active,
            "department_id": e.department_id,
            "partner": {"id": e.partner.pk, "tab_number": e.partner.tab_number, "full_name": e.partner.full_name}
            if e.partner_id else None,
            "bed_code": getattr(e, "bed_code", None),
            "manual_overrides": e.manual_overrides,
        }
    )
    return data


class DepartmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Department
        fields = ["id", "name"]


class EmployeeInputSerializer(serializers.Serializer):
    tab_number = serializers.CharField(max_length=30)
    full_name = serializers.CharField(max_length=255)
    sex = serializers.ChoiceField(choices=Sex.choices)
    email = serializers.EmailField(required=False, allow_null=True, allow_blank=True)
    department = serializers.PrimaryKeyRelatedField(queryset=Department.objects.all(), required=False, allow_null=True)
    position = serializers.CharField(max_length=255, required=False, allow_blank=True)
    category = serializers.ChoiceField(choices=Category.choices, required=False)
    camp = serializers.PrimaryKeyRelatedField(queryset=Camp.objects.all())
    shift = serializers.ChoiceField(choices=Shift.choices, required=False)
    rotation_group = serializers.CharField(max_length=10, required=False, allow_blank=True)
    partner = serializers.PrimaryKeyRelatedField(queryset=Employee.objects.all(), required=False, allow_null=True)
    is_newcomer = serializers.BooleanField(required=False)
