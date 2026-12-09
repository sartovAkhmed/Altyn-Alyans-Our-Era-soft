"""SP12 end-to-end: changes made through staff/housing services cancel conflicting sport bookings."""

from apps.housing import services as housing_services
from apps.housing.models import Stay
from apps.sports.models import BookingStatus
from apps.staff import services as staff_services


def test_sp12_shift_change_via_staff_service_cancels_booking(world, django_capture_on_commit_callbacks):
    user = world.worker(shift="DAY")
    evening = world.book(user, world.session(world.at(1, 21)))
    with django_capture_on_commit_callbacks(execute=True):
        staff_services.update_employee(world.admin, user.employee, {"shift": "NIGHT"})
    evening.refresh_from_db()
    assert evening.status == BookingStatus.CANCELLED


def test_sp12_early_checkout_via_housing_service_cancels_booking(world, django_capture_on_commit_callbacks):
    user = world.worker(shift="NIGHT", stay=(-2, 10))
    later = world.book(user, world.session(world.at(6, 17)))
    stay = Stay.objects.get(employee=user.employee)
    with django_capture_on_commit_callbacks(execute=True):
        housing_services.checkout(stay, world.day(3), world.admin, reason="early departure")
    later.refresh_from_db()
    assert later.status == BookingStatus.CANCELLED
