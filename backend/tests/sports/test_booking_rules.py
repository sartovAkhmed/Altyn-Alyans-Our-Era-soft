"""Booking rules SP1..SP7, SP10, SP14 through the API."""

from datetime import timedelta

import pytest
from django.db import IntegrityError, transaction

from apps.sports import services
from apps.sports.models import Booking, BookingStatus, Interest, Session


def post_booking(api_client_for, user, session, **extra):
    return api_client_for(user=user).post("/api/v1/bookings", {"session": session.pk, **extra}, format="json")


def test_sp1_session_of_other_camp_rejected(world, api_client_for):
    stranger = world.worker(camp=world.other_camp)
    s = world.session(world.at(1, 17))
    r = post_booking(api_client_for, stranger, s)
    assert r.status_code == 409 and r.json()["rule_code"] == "SP1"


def test_sp1_available_lists_only_own_camp(world, api_client_for):
    from apps.sports.models import Section, SportObject

    other_obj = SportObject.objects.create(camp=world.other_camp, name="Other gym")
    other_section = Section.objects.create(sport_object=other_obj, activity_type=world.atype)
    mine = world.session(world.at(1, 17))
    theirs = world.session(world.at(1, 17), section=other_section)
    user = world.worker(shift="NIGHT")
    r = api_client_for(user=user).get("/api/v1/sessions/available", {"date_from": world.day(1), "date_to": world.day(1)})
    ids = [x["id"] for x in r.json()]
    assert mine.pk in ids and theirs.pk not in ids
    # Direct access to another camp's session is hidden too.
    assert api_client_for(user=user).get(f"/api/v1/sessions/{theirs.pk}").status_code == 404


def test_sp2_outside_stay_rejected(world, api_client_for):
    user = world.worker(shift="NIGHT", stay=(-2, 3))
    s = world.session(world.at(5, 17))
    r = post_booking(api_client_for, user, s)
    assert r.status_code == 409 and r.json()["rule_code"] == "SP2"


def test_sp2_arrival_and_departure_days_inclusive(world, api_client_for):
    user = world.worker(shift="NIGHT", stay=(1, 3))
    arrival = world.session(world.at(1, 17))
    departure = world.session(world.at(3, 17))
    assert post_booking(api_client_for, user, arrival).status_code == 201
    assert post_booking(api_client_for, user, departure).status_code == 201


def test_sp2_guest_uses_booking_dates(world, api_client_for):
    guest = world.guest(dates=(0, 2))
    assert post_booking(api_client_for, guest, world.session(world.at(1, 12))).status_code == 201
    r = post_booking(api_client_for, guest, world.session(world.at(4, 12)))
    assert r.json()["rule_code"] == "SP2"


def test_sp2_deactivated_employee_cannot_book(world, api_client_for):
    user = world.worker(shift="NIGHT")
    user.employee.is_active = False
    user.employee.save()
    r = post_booking(api_client_for, user, world.session(world.at(1, 17)))
    assert r.json()["rule_code"] == "SP2"


def test_sp3_full_session_rejected(world, api_client_for):
    s = world.session(world.at(1, 17), capacity=1)
    first, second = world.worker(shift="NIGHT"), world.worker(shift="NIGHT")
    assert post_booking(api_client_for, first, s).status_code == 201
    r = post_booking(api_client_for, second, s)
    assert r.status_code == 409 and r.json()["rule_code"] == "SP3"


def test_sp4_double_booking_rejected(world, api_client_for):
    user = world.worker(shift="NIGHT")
    s = world.session(world.at(1, 17))
    assert post_booking(api_client_for, user, s).status_code == 201
    r = post_booking(api_client_for, user, s)
    assert r.status_code == 409 and r.json()["rule_code"] == "SP4"


def test_sp4_unique_index_in_database(world):
    user = world.worker(shift="NIGHT")
    s = world.session(world.at(1, 17))
    world.book(user, s)
    with pytest.raises(IntegrityError), transaction.atomic():
        world.book(user, s)
    # Cancelled bookings do not block a new one.
    Booking.objects.filter(session=s, user=user).update(status=BookingStatus.CANCELLED)
    world.book(user, s)


def test_sp5_session_overlapping_day_shift_rejected(world, api_client_for):
    user = world.worker(shift="DAY")
    r = post_booking(api_client_for, user, world.session(world.at(1, 10)))
    assert r.status_code == 409 and r.json()["rule_code"] == "SP5"


def test_sp5_night_shift_crosses_midnight(world, api_client_for):
    user = world.worker(shift="NIGHT")
    evening = post_booking(api_client_for, user, world.session(world.at(1, 21)))
    morning = post_booking(api_client_for, user, world.session(world.at(2, 6)))
    assert evening.json()["rule_code"] == "SP5"
    assert morning.json()["rule_code"] == "SP5"
    assert post_booking(api_client_for, user, world.session(world.at(1, 17))).status_code == 201


def test_sp6_overlap_with_own_booking_rejected(world, api_client_for):
    from apps.sports.models import Section

    other_section = Section.objects.create(sport_object=world.obj, activity_type=world.atype, name="Other")
    user = world.worker(shift="NIGHT")
    assert post_booking(api_client_for, user, world.session(world.at(1, 17))).status_code == 201
    r = post_booking(api_client_for, user, world.session(world.at(1, 18), section=other_section))
    assert r.status_code == 409 and r.json()["rule_code"] == "SP6"


def test_sp7_warning_when_gap_to_shift_is_short(world, api_client_for):
    user = world.worker(shift="DAY")
    r = post_booking(api_client_for, user, world.session(world.at(1, 6), minutes=90))  # ends 07:30, shift at 08:00
    assert r.status_code == 201
    assert r.json()["warning"]["rule_code"] == "SP7"
    assert r.json()["status"] == "booked"


def test_sp7_threshold_is_per_camp(world, api_client_for):
    world.camp.shift_warning_minutes = 20
    world.camp.save()
    user = world.worker(shift="DAY")
    r = post_booking(api_client_for, user, world.session(world.at(1, 6), minutes=90))
    assert r.status_code == 201 and r.json()["warning"] is None


def test_sp7_warning_shown_in_available_list(world, api_client_for):
    s = world.session(world.at(1, 6), minutes=90)
    user = world.worker(shift="DAY")
    r = api_client_for(user=user).get("/api/v1/sessions/available", {"date_from": world.day(1), "date_to": world.day(1)})
    item = next(x for x in r.json() if x["id"] == s.pk)
    assert item["can_book"] is True and item["warning"]["rule_code"] == "SP7"


def test_sp10_interest_only_when_full(world, api_client_for):
    s = world.session(world.at(1, 17), capacity=1)
    first, second = world.worker(shift="NIGHT"), world.worker(shift="NIGHT")
    client = api_client_for(user=second)
    assert client.post("/api/v1/interests", {"session": s.pk}, format="json").status_code == 400
    post_booking(api_client_for, first, s)
    assert client.post("/api/v1/interests", {"session": s.pk}, format="json").status_code == 201
    assert client.post("/api/v1/interests", {"session": s.pk}, format="json").status_code == 201  # idempotent
    assert Interest.objects.filter(session=s).count() == 1
    r = client.get("/api/v1/sessions/available", {"date_from": world.day(1), "date_to": world.day(1)})
    item = next(x for x in r.json() if x["id"] == s.pk)
    assert item["interested"] is True and item["block"]["rule_code"] == "SP3"


def test_sp14_noshow_block_disabled_by_default(world, api_client_for):
    user = world.worker(shift="NIGHT")
    for d in (2, 3, 4):
        world.book(user, world.session(world.at(-d, 17)), attendance="no_show")
    assert post_booking(api_client_for, user, world.session(world.at(1, 17))).status_code == 201


def test_sp14_noshow_block_after_limit(world, api_client_for):
    world.camp.noshow_block_count = 2
    world.camp.noshow_block_days = 30
    world.camp.save()
    user = world.worker(shift="NIGHT")
    for d in (2, 3):
        world.book(user, world.session(world.at(-d, 17)), attendance="no_show")
    r = post_booking(api_client_for, user, world.session(world.at(1, 17)))
    assert r.status_code == 409 and r.json()["rule_code"] == "SP14"


def test_sp9_worker_cannot_book_after_start(world, api_client_for):
    from django.utils import timezone

    user = world.guest(dates=(-2, 10))
    s = world.session(timezone.now() - timedelta(minutes=5), minutes=60)
    r = post_booking(api_client_for, user, s)
    assert r.status_code == 409 and r.json()["rule_code"] == "SP9"


def test_seats_layout_validation(world, api_client_for):
    world.obj.layout_template = "seats"
    world.obj.layout = {"seats": [{"code": "A1"}, {"code": "A2"}]}
    world.obj.save()
    s = world.session(world.at(1, 17))
    assert s.capacity == 2
    a, b, c = (world.worker(shift="NIGHT") for _ in range(3))
    assert post_booking(api_client_for, a, s, seat_code="Z9").status_code == 400
    assert post_booking(api_client_for, a, s, seat_code="A2").json()["seat_code"] == "A2"
    assert post_booking(api_client_for, b, s, seat_code="A2").status_code == 409
    assert post_booking(api_client_for, b, s).json()["seat_code"] == "A1"  # auto-assigned
    assert post_booking(api_client_for, c, s).json()["rule_code"] == "SP3"
    detail = api_client_for(user=a).get(f"/api/v1/sessions/{s.pk}").json()
    assert sorted(detail["taken_seats"]) == ["A1", "A2"] and detail["layout_template"] == "seats"


def test_teams_layout_assigns_team_slot(world, api_client_for):
    world.obj.layout_template = "teams"
    world.obj.layout = {"teams": [{"code": "A", "size": 2}, {"code": "B", "size": 2}]}
    world.obj.save()
    s = world.session(world.at(1, 17))
    assert s.capacity == 4
    a, b = world.worker(shift="NIGHT"), world.worker(shift="NIGHT")
    assert post_booking(api_client_for, a, s, seat_code="B", team_name="Bears").json()["seat_code"] == "B-1"
    assert post_booking(api_client_for, b, s, team_name="Aces").json()["seat_code"].startswith("A-")  # balances teams


def test_sessions_generation_idempotent(world):
    from datetime import time

    from apps.sports.models import ScheduleTemplate

    ScheduleTemplate.objects.create(section=world.section, weekday=0, start=time(17), end=time(19))
    ScheduleTemplate.objects.create(section=world.section, weekday=3, start=time(23), end=time(1))  # crosses midnight
    created = services.generate_sessions(world.section, weeks=4, start_date=world.today)
    assert created == 8
    assert services.generate_sessions(world.section, weeks=4, start_date=world.today) == 0
    night = Session.objects.filter(section=world.section).order_by("-ends_at").first()
    assert night.ends_at > night.starts_at


def test_seed_hook_generated_sessions(materials_db):
    from apps.sports.models import Section

    for section in Section.objects.filter(is_active=True, schedule__isnull=False).distinct():
        assert Session.objects.filter(section=section).exists()
