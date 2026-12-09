from django.contrib import admin

from .models import ActivityType, Booking, Interest, ScheduleTemplate, Section, Session, SportObject


@admin.register(SportObject)
class SportObjectAdmin(admin.ModelAdmin):
    list_display = ("name", "camp", "layout_template", "capacity")
    list_filter = ("camp", "layout_template")


@admin.register(ActivityType)
class ActivityTypeAdmin(admin.ModelAdmin):
    list_display = ("name", "requires_booking", "has_instructor", "cancel_window_minutes")


class ScheduleTemplateInline(admin.TabularInline):
    model = ScheduleTemplate
    extra = 0


@admin.register(Section)
class SectionAdmin(admin.ModelAdmin):
    list_display = ("__str__", "sport_object", "activity_type", "instructor", "capacity_override", "cancel_window_minutes", "is_active")
    list_filter = ("sport_object__camp", "activity_type", "is_active")
    inlines = [ScheduleTemplateInline]


@admin.register(Session)
class SessionAdmin(admin.ModelAdmin):
    list_display = ("id", "section", "starts_at", "ends_at", "capacity", "is_cancelled")
    list_filter = ("section__sport_object__camp", "is_cancelled")
    date_hierarchy = "starts_at"


@admin.register(Booking)
class BookingAdmin(admin.ModelAdmin):
    list_display = ("id", "session", "user", "seat_code", "status", "attendance", "created_offline", "created_at")
    list_filter = ("status", "attendance", "created_offline")
    raw_id_fields = ("session", "user")


@admin.register(Interest)
class InterestAdmin(admin.ModelAdmin):
    list_display = ("id", "session", "user", "created_at")
    raw_id_fields = ("session", "user")
