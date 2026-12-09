from django.contrib import admin

from .models import ImportBatch, ImportRow


class ImportRowInline(admin.TabularInline):
    model = ImportRow
    extra = 0
    fields = ["sheet", "row_no", "status", "is_newcomer", "applied_at"]
    readonly_fields = fields
    can_delete = False
    show_change_link = True


@admin.register(ImportBatch)
class ImportBatchAdmin(admin.ModelAdmin):
    list_display = ["id", "file_name", "shift_date", "status", "uploaded_at", "applied_at"]
    list_filter = ["status"]
    search_fields = ["file_name", "file_hash"]
    readonly_fields = ["file_hash", "uploaded_at", "applied_at", "stats", "file_errors", "previous"]
    inlines = [ImportRowInline]


@admin.register(ImportRow)
class ImportRowAdmin(admin.ModelAdmin):
    list_display = ["id", "batch", "sheet", "row_no", "status", "is_newcomer", "applied_at"]
    list_filter = ["sheet", "status", "is_newcomer"]
    search_fields = ["raw__tab_number", "raw__full_name"]
