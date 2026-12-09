"""Account services: demo users, login helpers. (Extended by the accounts/auth work stream.)"""

from apps.camps.models import Camp

from .models import Role, User


def ensure_demo_users() -> list[User]:
    """Create one demo user per role (used by demo login, A8). Data-driven: no hardcoded names/ids."""
    from apps.housing.models import Stay, StayStatus
    from apps.sports.models import Section

    users = []
    camps = list(Camp.objects.order_by("id"))
    first_camp = camps[0] if camps else None

    def upsert(username, role, first_name, **extra):
        user, _ = User.objects.update_or_create(
            username=username, defaults={"role": role, "first_name": first_name, "is_demo": True, **extra}
        )
        if not user.has_usable_password():
            user.set_unusable_password()
            user.save(update_fields=["password"])
        users.append(user)
        return user

    upsert("demo_superadmin", Role.SUPERADMIN, "Суперадмин", is_staff=True, is_superuser=True)
    upsert("demo_hr", Role.HR, "Отдел кадров")
    upsert("demo_sport_admin", Role.SPORT_ADMIN, "Админ спорта")
    for i, camp in enumerate(camps, start=1):
        upsert(f"demo_commandant_{i}", Role.COMMANDANT, f"Комендант: {camp.name}", camp=camp)

    # Instructors: one user per distinct instructor name in sections.
    for i, name in enumerate(sorted({s.instructor_name for s in Section.objects.exclude(instructor_name="")}), start=1):
        user = upsert(f"demo_instructor_{i}", Role.INSTRUCTOR, name)
        Section.objects.filter(instructor_name=name, instructor__isnull=True).update(instructor=user)

    # Worker: an employee who currently lives in the first camp.
    stay = (
        Stay.objects.filter(employee__isnull=False, status=StayStatus.CONFIRMED, bed__room__floor__building__camp=first_camp)
        .select_related("employee").order_by("-date_to", "employee__tab_number").first()
    )
    if stay:
        User.objects.filter(employee=stay.employee).exclude(username="demo_worker").update(employee=None)
        upsert("demo_worker", Role.WORKER, stay.employee.full_name, employee=stay.employee, camp=None)
    guest_stay = (
        Stay.objects.filter(guest_booking__isnull=False, status=StayStatus.CONFIRMED)
        .select_related("guest_booking").order_by("-date_to").first()
    )
    if guest_stay:
        User.objects.filter(guest_booking=guest_stay.guest_booking).exclude(username="demo_guest").update(guest_booking=None)
        upsert("demo_guest", Role.GUEST, guest_stay.guest_booking.full_name, guest_booking=guest_stay.guest_booking)
    return users
