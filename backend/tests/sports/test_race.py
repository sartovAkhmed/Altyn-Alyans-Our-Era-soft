"""SP3 race: many parallel requests for the last seat, real concurrency against PostgreSQL.

Each thread has its own DB connection and the data is committed, so the test does not use the transactional `db`
fixture (that would flush the seeded materials). It creates its own isolated data and removes it afterwards.
"""

import threading
from datetime import time, timedelta

import pytest
from django.db import connection
from rest_framework.test import APIClient

THREADS = 50


@pytest.fixture
def committed_world(django_db_setup, django_db_blocker):
    from apps.accounts.models import User
    from apps.camps.models import Camp
    from apps.housing.models import GuestBooking
    from apps.sports import services
    from apps.sports.models import ActivityType, Booking, Interest, Section, Session, SportObject

    with django_db_blocker.unblock():
        tag = f"race{threading.get_ident()}"
        camp = Camp.objects.create(name=f"Race camp {tag}", code=tag)
        atype = ActivityType.objects.create(name=f"Race type {tag}")
        obj = SportObject.objects.create(camp=camp, name="Race gym", capacity=5)
        section = Section.objects.create(sport_object=obj, activity_type=atype)
        today = services.today()
        starts = services.at(today + timedelta(days=1), time(17, 0))
        session = Session.objects.create(section=section, starts_at=starts, ends_at=starts + timedelta(hours=1), capacity=5)
        guests = [
            GuestBooking.objects.create(external_id=f"{tag}-{i}", full_name=f"Race guest {i}", sex="M", camp=camp,
                                        date_from=today, date_to=today + timedelta(days=3))
            for i in range(THREADS + 4)
        ]
        users = [User.objects.create(username=f"{tag}-{i}", role="guest", guest_booking=g) for i, g in enumerate(guests)]
        for u in users[:4]:  # 4 of 5 seats taken: one seat left
            Booking.objects.create(session=session, user=u)
        try:
            yield session, users[4:]
        finally:
            Booking.objects.filter(session__section=section).delete()
            Interest.objects.filter(session__section=section).delete()
            Session.objects.filter(section=section).delete()
            section.delete()
            obj.delete()
            atype.delete()
            for u in users:
                u.notifications.all().delete()
            User.objects.filter(pk__in=[u.pk for u in users]).delete()
            GuestBooking.objects.filter(pk__in=[g.pk for g in guests]).delete()
            from apps.audit.models import AuditLog

            AuditLog.objects.filter(camp=camp).update(camp=None)
            camp.delete()


def test_sp3_race_for_last_seat(committed_world, django_db_blocker):
    from apps.sports.models import Booking

    session, users = committed_world
    barrier = threading.Barrier(THREADS)
    results = []
    lock = threading.Lock()

    def worker(user):
        try:
            client = APIClient()
            client.force_authenticate(user=user)
            barrier.wait(timeout=30)
            r = client.post("/api/v1/bookings", {"session": session.pk}, format="json")
            body = r.json()
            with lock:
                results.append((r.status_code, body.get("rule_code")))
        finally:
            connection.close()

    with django_db_blocker.unblock():
        threads = [threading.Thread(target=worker, args=(u,)) for u in users]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=120)
        assert len(results) == THREADS
        assert sum(1 for code, _ in results if code == 201) == 1
        assert all(rule == "SP3" for code, rule in results if code != 201)
        assert Booking.objects.filter(session=session, status__in=["booked", "pending"]).count() == session.capacity
