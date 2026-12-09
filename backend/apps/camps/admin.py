from django.contrib import admin

from .models import Bed, Building, BuildingDepartment, Camp, Floor, Room


@admin.register(Camp)
class CampAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "shift_warning_minutes", "noshow_block_count", "noshow_block_days")
    search_fields = ("name", "code")


@admin.register(Building)
class BuildingAdmin(admin.ModelAdmin):
    list_display = ("code", "name", "camp", "purpose", "is_guest_default")
    list_filter = ("camp", "is_guest_default")
    search_fields = ("code", "name")


@admin.register(Floor)
class FloorAdmin(admin.ModelAdmin):
    list_display = ("building", "number", "is_female")
    list_filter = ("building__camp", "building", "is_female")


@admin.register(Room)
class RoomAdmin(admin.ModelAdmin):
    list_display = ("code", "floor", "capacity", "status")
    list_filter = ("status", "floor__building__camp", "floor__building")
    search_fields = ("code",)


@admin.register(Bed)
class BedAdmin(admin.ModelAdmin):
    list_display = ("code", "room", "number", "partner_a", "partner_b")
    list_filter = ("room__floor__building__camp",)
    search_fields = ("code",)
    raw_id_fields = ("room", "partner_a", "partner_b")


@admin.register(BuildingDepartment)
class BuildingDepartmentAdmin(admin.ModelAdmin):
    list_display = ("building", "department", "category", "shift", "sex", "is_guest")
    list_filter = ("building__camp", "building", "is_guest")
