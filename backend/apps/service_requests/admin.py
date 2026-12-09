from django.contrib import admin

from .models import ServiceRequest


@admin.register(ServiceRequest)
class ServiceRequestAdmin(admin.ModelAdmin):
    list_display = ("id", "category", "status", "location", "user", "created_at")
    list_filter = ("status", "category", "camp")
