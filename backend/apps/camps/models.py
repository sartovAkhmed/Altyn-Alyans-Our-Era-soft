from django.db import models


class Camp(models.Model):
    name = models.CharField(max_length=255, unique=True)  # "Пионерский лагерь"
    code = models.CharField(max_length=50, unique=True)
    # SP7: warn if less than N minutes between a session and the person's shift.
    shift_warning_minutes = models.PositiveIntegerField(default=60)
    # SP14: block booking after N no-shows within M days. Null = disabled (default).
    noshow_block_count = models.PositiveIntegerField(null=True, blank=True)
    noshow_block_days = models.PositiveIntegerField(default=30)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Building(models.Model):
    camp = models.ForeignKey(Camp, on_delete=models.PROTECT, related_name="buildings")
    code = models.CharField(max_length=20)  # П1..П4, Л1, Л2
    name = models.CharField(max_length=255, blank=True)
    purpose = models.CharField(max_length=255, blank=True)
    is_guest_default = models.BooleanField(default=False)  # default building for guests (П4)

    class Meta:
        ordering = ["camp_id", "code"]
        constraints = [models.UniqueConstraint(fields=["camp", "code"], name="uniq_building_code_per_camp")]

    def __str__(self):
        return self.code


class Floor(models.Model):
    building = models.ForeignKey(Building, on_delete=models.PROTECT, related_name="floors")
    number = models.IntegerField()
    is_female = models.BooleanField(default=False)

    class Meta:
        ordering = ["building_id", "number"]
        constraints = [models.UniqueConstraint(fields=["building", "number"], name="uniq_floor_number")]

    def __str__(self):
        return f"{self.building.code}/{self.number}"


class RoomStatus(models.TextChoices):
    ACTIVE = "active", "Active"
    REPAIR = "repair", "Repair"


class BedStatus(models.TextChoices):
    ACTIVE = "active", "Active"
    REPAIR = "repair", "Repair"
    BROKEN = "broken", "Broken"


class PlanSide(models.TextChoices):
    TOP = "top", "Top"
    BOTTOM = "bottom", "Bottom"


class Room(models.Model):
    floor = models.ForeignKey(Floor, on_delete=models.PROTECT, related_name="rooms")
    code = models.CharField(max_length=30)  # П1-201
    capacity = models.PositiveIntegerField()
    status = models.CharField(max_length=10, choices=RoomStatus.choices, default=RoomStatus.ACTIVE)
    # Floor plan position (Q48). Null = auto layout.
    plan_x = models.IntegerField(null=True, blank=True)
    plan_y = models.IntegerField(null=True, blank=True)
    plan_side = models.CharField(max_length=10, choices=PlanSide.choices, blank=True)

    class Meta:
        ordering = ["code"]
        constraints = [
            models.UniqueConstraint(fields=["floor", "code"], name="uniq_room_code_per_floor"),
            models.CheckConstraint(condition=models.Q(capacity__gte=1), name="room_capacity_positive"),
        ]

    def __str__(self):
        return self.code


class Bed(models.Model):
    room = models.ForeignKey(Room, on_delete=models.PROTECT, related_name="beds")
    code = models.CharField(max_length=40, unique=True)  # П1-201-1
    number = models.PositiveIntegerField()
    # H5: a bed under repair or broken is not used, like a room under repair.
    status = models.CharField(max_length=10, choices=BedStatus.choices, default=BedStatus.ACTIVE)
    # Pair of shift partners assigned to the bed (H3). Empty = unassigned bed.
    partner_a = models.ForeignKey(
        "staff.Employee", null=True, blank=True, on_delete=models.SET_NULL, related_name="beds_as_a"
    )
    partner_b = models.ForeignKey(
        "staff.Employee", null=True, blank=True, on_delete=models.SET_NULL, related_name="beds_as_b"
    )

    class Meta:
        ordering = ["code"]
        constraints = [models.UniqueConstraint(fields=["room", "number"], name="uniq_bed_number_per_room")]

    def __str__(self):
        return self.code

    @property
    def is_assigned(self) -> bool:
        return bool(self.partner_a_id or self.partner_b_id)


class BuildingDepartment(models.Model):
    """Rule S1 mapping (Appendix 1): which people belong to which building. Editable in admin.

    A row matches a person if every non-empty field matches. Empty department = any department.
    """

    building = models.ForeignKey(Building, on_delete=models.CASCADE, related_name="department_rules")
    department = models.ForeignKey("staff.Department", null=True, blank=True, on_delete=models.CASCADE)
    category = models.CharField(max_length=10, blank=True)  # ITR | WORKER | ""
    shift = models.CharField(max_length=10, blank=True)  # DAY | NIGHT | ""
    sex = models.CharField(max_length=1, blank=True)  # M | F | ""
    is_guest = models.BooleanField(default=False)  # building intended for guests

    class Meta:
        ordering = ["building_id", "id"]
