"""Sport test world: an isolated camp with its own rooms, people and sessions (no dependency on material names)."""

import itertools
from datetime import timedelta

import pytest

from apps.sports import services

_seq = itertools.count(1)


class World:
    def __init__(self, user_factory):
        from apps.camps.models import Building, Camp, Floor
        from apps.sports.models import ActivityType, Section, SportObject

        n = next(_seq)
        self.n = n
        self.user_factory = user_factory
        self.camp = Camp.objects.create(name=f"Test camp {n}", code=f"tc{n}", shift_warning_minutes=60)
        self.other_camp = Camp.objects.create(name=f"Other camp {n}", code=f"oc{n}")
        building = Building.objects.create(camp=self.camp, code=f"T{n}")
        self.floor = Floor.objects.create(building=building, number=1)
        self.today = services.today()
        self.instructor = user_factory(role="instructor", first_name="Coach")
        self.admin = user_factory(role="sport_admin", first_name="Sport admin")
        self.atype = ActivityType.objects.create(name=f"Type {n}", cancel_window_minutes=60)
        self.obj = SportObject.objects.create(camp=self.camp, name=f"Gym {n}", capacity=3)
        self.section = Section.objects.create(sport_object=self.obj, activity_type=self.atype, name=f"Section {n}",
                                              instructor=self.instructor)
        self._rooms = itertools.count(1)

    def day(self, offset: int):
        return self.today + timedelta(days=offset)

    def at(self, offset: int, hh: int, mm: int = 0):
        from datetime import time

        return services.at(self.day(offset), time(hh, mm))

    def session(self, starts_at, minutes=90, capacity=None, section=None):
        from apps.sports.models import Session

        section = section or self.section
        return Session.objects.create(section=section, starts_at=starts_at, ends_at=starts_at + timedelta(minutes=minutes),
                                      capacity=capacity or services.section_capacity(section))

    def _bed(self):
        from apps.camps.models import Bed, Room

        i = next(self._rooms)
        room = Room.objects.create(floor=self.floor, code=f"T{self.n}-{i:03d}", capacity=1)
        return Bed.objects.create(room=room, code=f"T{self.n}-{i:03d}-1", number=1)

    def worker(self, shift="DAY", stay=(-2, 10), camp=None, name=None):
        from apps.housing.models import Stay, StayStatus
        from apps.staff.models import Employee

        camp = camp or self.camp
        k = next(_seq)
        emp = Employee.objects.create(tab_number=f"T{self.n}-{k}", full_name=name or f"Worker {k}", sex="M", camp=camp, shift=shift)
        if stay:
            Stay.objects.create(bed=self._bed(), employee=emp, date_from=self.day(stay[0]), date_to=self.day(stay[1]),
                                status=StayStatus.CONFIRMED)
        user = self.user_factory(role="worker", employee=emp)
        return user

    def guest(self, dates=(-1, 5), camp=None):
        from apps.housing.models import GuestBooking

        k = next(_seq)
        gb = GuestBooking.objects.create(external_id=f"TG{self.n}-{k}", full_name=f"Guest {k}", sex="M",
                                         date_from=self.day(dates[0]), date_to=self.day(dates[1]), camp=camp or self.camp)
        return self.user_factory(role="guest", guest_booking=gb)

    def book(self, user, session, **kw):
        from apps.sports.models import Booking

        return Booking.objects.create(session=session, user=user, **kw)


@pytest.fixture
def world(materials_db, user_factory):
    return World(user_factory)
