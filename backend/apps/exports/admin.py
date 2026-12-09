from django.contrib import admin

from .models import ExportTemplate


@admin.register(ExportTemplate)
class ExportTemplateAdmin(admin.ModelAdmin):
    list_display = ("name", "owner", "report", "format", "created_at")
    list_filter = ("report", "format")
    search_fields = ("name", "owner__username")
