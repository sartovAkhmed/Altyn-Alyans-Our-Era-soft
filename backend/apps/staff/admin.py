from django.contrib import admin

from .models import Department, Employee


@admin.register(Department)
class DepartmentAdmin(admin.ModelAdmin):
    list_display = ("name",)
    search_fields = ("name",)


@admin.register(Employee)
class EmployeeAdmin(admin.ModelAdmin):
    list_display = ("tab_number", "full_name", "email", "department", "camp", "shift", "rotation_group", "category", "is_active")
    list_filter = ("camp", "department", "shift", "category", "sex", "is_active", "is_newcomer")
    search_fields = ("tab_number", "full_name", "email")
    raw_id_fields = ("partner",)
