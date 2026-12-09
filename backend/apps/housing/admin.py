from django.contrib import admin

from .models import GuestBooking, PendingDecision, RuleConfig, Stay


@admin.register(Stay)
class StayAdmin(admin.ModelAdmin):
    list_display = ["id", "bed", "employee", "guest_booking", "date_from", "date_to", "status", "source", "score"]
    list_filter = ["status", "source", "bed__room__floor__building__camp"]
    search_fields = ["bed__code", "employee__tab_number", "employee__full_name", "guest_booking__external_id"]
    raw_id_fields = ["bed", "employee", "guest_booking", "import_batch", "confirmed_by"]
    date_hierarchy = "date_from"


@admin.register(GuestBooking)
class GuestBookingAdmin(admin.ModelAdmin):
    list_display = ["external_id", "full_name", "sex", "organization", "date_from", "date_to", "camp", "status"]
    list_filter = ["status", "sex", "camp"]
    search_fields = ["external_id", "full_name", "organization"]
    exclude = ["access_code_hash"]


@admin.register(RuleConfig)
class RuleConfigAdmin(admin.ModelAdmin):
    list_display = ["code", "enabled", "is_hard", "weight"]
    list_editable = ["enabled", "is_hard", "weight"]


@admin.register(PendingDecision)
class PendingDecisionAdmin(admin.ModelAdmin):
    list_display = ["id", "kind", "employee", "guest_booking", "camp", "date_from", "date_to", "rule_code", "resolved_at"]
    list_filter = ["kind", "camp", "rule_code"]
    raw_id_fields = ["employee", "guest_booking", "import_batch", "resolved_by"]
