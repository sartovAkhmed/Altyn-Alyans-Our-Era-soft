from django.contrib.auth.models import AbstractUser
from django.db import models


class Role(models.TextChoices):
    SUPERADMIN = "superadmin", "Superadmin"
    COMMANDANT = "commandant", "Commandant"
    HR = "hr", "HR"
    SPORT_ADMIN = "sport_admin", "Sport admin"
    INSTRUCTOR = "instructor", "Instructor"
    WORKER = "worker", "Worker"
    GUEST = "guest", "Guest"


class User(AbstractUser):
    """Application user. Employees log in with Google (email), guests with a booking code."""

    email = models.EmailField(unique=True, null=True, blank=True)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.WORKER)
    # Commandant: own camp (A6). Worker/guest: derived from employee/guest booking.
    camp = models.ForeignKey("camps.Camp", null=True, blank=True, on_delete=models.SET_NULL, related_name="users")
    employee = models.OneToOneField(
        "staff.Employee", null=True, blank=True, on_delete=models.SET_NULL, related_name="user"
    )
    guest_booking = models.OneToOneField(
        "housing.GuestBooking", null=True, blank=True, on_delete=models.SET_NULL, related_name="user"
    )
    # Sport admin may be limited to some camps; empty = all camps.
    sport_camps = models.ManyToManyField("camps.Camp", blank=True, related_name="sport_admins")
    language = models.CharField(max_length=5, default="ru")
    is_demo = models.BooleanField(default=False)

    def __str__(self):
        return self.get_full_name() or self.username

    @property
    def effective_camp_id(self):
        if self.camp_id:
            return self.camp_id
        if self.employee_id:
            return self.employee.camp_id
        if self.guest_booking_id:
            return self.guest_booking.camp_id
        return None


class UnknownLoginAttempt(models.Model):
    """Google login with an email that is not in the directory (A2). Admin can link it manually."""

    email = models.EmailField()
    full_name = models.CharField(max_length=255, blank=True)
    attempted_at = models.DateTimeField(auto_now_add=True)
    resolved = models.BooleanField(default=False)

    class Meta:
        ordering = ["-attempted_at"]
