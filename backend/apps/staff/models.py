from django.db import models


class Sex(models.TextChoices):
    MALE = "M", "M"
    FEMALE = "F", "F"


class Category(models.TextChoices):
    ITR = "ITR", "ITR"
    WORKER = "WORKER", "Worker"


class Shift(models.TextChoices):
    DAY = "DAY", "Day"  # 08:00-20:00
    NIGHT = "NIGHT", "Night"  # 20:00-08:00


class Department(models.Model):
    name = models.CharField(max_length=255, unique=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Employee(models.Model):
    tab_number = models.CharField(max_length=30, unique=True)
    email = models.EmailField(unique=True, null=True, blank=True)
    full_name = models.CharField(max_length=255)
    sex = models.CharField(max_length=1, choices=Sex.choices)
    department = models.ForeignKey(Department, null=True, blank=True, on_delete=models.SET_NULL, related_name="employees")
    position = models.CharField(max_length=255, blank=True)
    category = models.CharField(max_length=10, choices=Category.choices, default=Category.WORKER)
    camp = models.ForeignKey("camps.Camp", on_delete=models.PROTECT, related_name="employees")
    shift = models.CharField(max_length=10, choices=Shift.choices, default=Shift.DAY)
    rotation_group = models.CharField(max_length=10, blank=True)  # 1А..4Б
    partner = models.ForeignKey("self", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    is_active = models.BooleanField(default=True)
    is_newcomer = models.BooleanField(default=False)  # created from an arrival list
    # Fields edited manually in the app: {field: {"value": ..., "by": user_id, "at": iso}} (Q9).
    manual_overrides = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["tab_number"]
        indexes = [models.Index(fields=["full_name"])]

    def __str__(self):
        return f"{self.tab_number} {self.full_name}"

    @property
    def rotation_letter(self) -> str:
        """Group letter А/Б used by rule S2."""
        return self.rotation_group[-1:] if self.rotation_group else ""
