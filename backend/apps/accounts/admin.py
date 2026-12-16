from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import UnknownLoginAttempt, User


@admin.register(User)
class AppUserAdmin(UserAdmin):
    list_display = ("username", "email", "role", "camp", "employee", "is_demo", "is_active")
    list_filter = ("role", "is_demo", "is_active", "camp")
    search_fields = ("username", "email", "first_name", "last_name", "employee__tab_number")
    raw_id_fields = ("employee", "guest_booking")
    fieldsets = UserAdmin.fieldsets + (
        ("Vakhta", {"fields": ("role", "camp", "employee", "guest_booking", "sport_camps", "language", "is_demo")}),
    )


@admin.register(UnknownLoginAttempt)
class UnknownLoginAttemptAdmin(admin.ModelAdmin):
    list_display = ("email", "full_name", "attempted_at", "resolved")
    list_filter = ("resolved",)
    search_fields = ("email", "full_name")
