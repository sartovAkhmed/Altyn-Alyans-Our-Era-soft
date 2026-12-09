from datetime import timedelta

import pytest
from django.utils import timezone

from apps.camps.models import Bed, Building, Camp, Floor, Room
from apps.staff.models import Employee


@pytest.fixture
def camps(materials_db):
    c = list(Camp.objects.order_by("id"))
    assert len(c) >= 2, "materials must contain at least two camps"
    return c


@pytest.fixture
def commandant(user_factory, camps):
    return user_factory(role="commandant", camp=camps[0])


@pytest.fixture
def commandant_client(api_client_for, commandant):
    return api_client_for(user=commandant)


@pytest.fixture
def admin_client(api_client_for):
    return api_client_for(role="superadmin")


@pytest.fixture
def structure(camps):
    """A fresh building/floor/room/bed tree in the first camp (independent of seeded data)."""
    building = Building.objects.create(camp=camps[0], code="T-1")
    floor = Floor.objects.create(building=building, number=1)
    room = Room.objects.create(floor=floor, code="T-1-101", capacity=2)
    beds = [Bed.objects.create(room=room, number=n, code=f"T-1-101-{n}") for n in (1, 2)]
    return building, floor, room, beds


@pytest.fixture
def employee(camps):
    return Employee.objects.create(tab_number="T9001", full_name="Тестов Тест", sex="M", camp=camps[0], email="t9001@example.com")


@pytest.fixture
def future_stay(structure, employee):
    from apps.housing.models import Stay

    today = timezone.localdate()
    return Stay.objects.create(bed=structure[3][0], employee=employee, date_from=today + timedelta(days=5),
                               date_to=today + timedelta(days=15), status="confirmed")
