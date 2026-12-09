"""Cancellation, admin overrides, attendance, auto-cancellation, schedule changes, recurring and offline (SP8..SP18)."""

from datetime import timedelta

from django.utils import timezone

from apps.audit.models import AuditLog
from apps.notifications.models import Notification
from apps.sports import services
from apps.sports.models import Booking, BookingStatus, Interest


def soon(minutes):
    return timezone.now() + timedelta(minutes=minutes)


# ---------------------------------------------------------------- SP8 / SP9


def test_sp8_worker_cancels_before_window(world, api_client_for):
    user = world.worker(shift="NIGHT")
    b = world.book(user, world.session(world.at(1, 17)))
    r = api_client_for(user=user).delete(f"/api/v1/bookings/{b.pk}")
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert AuditLog.objects.filter(object_type="sports.booking", object_id=str(b.pk), action="booking.cancel").exists()


def test_sp8_worker_cannot_cancel_after_window(world, api_client_for):
    user = world.guest(dates=(-1, 3))
    b = world.book(user, world.session(soon(30)))
    r = api_client_for(user=user).delete(f"/api/v1/bookings/{b.pk}")
    assert r.status_code == 409 and r.json()["rule_code"] == "SP8"


def test_sp8_window_configured_per_section(world, api_client_for):
    world.section.cancel_window_minutes = 10
    world.section.save()
    user = world.guest(dates=(-1, 3))
    b = world.book(user, world.session(soon(30)))
    assert api_client_for(user=user).delete(f"/api/v1/bookings/{b.pk}").status_code == 200


def test_sp9_admin_cancel_after_window_requires_reason(world, api_client_for):
    user = world.guest(dates=(-1, 3))
    b = world.book(user, world.session(soon(30)))
    client = api_client_for(user=world.admin)
    r = client.post(f"/api/v1/bookings/{b.pk}/cancel", {}, format="json")
    assert r.status_code == 400 and r.json()["code"] == "reason_required"
    r = client.post(f"/api/v1/bookings/{b.pk}/cancel", {"reason": "Sick"}, format="json")
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    log = AuditLog.objects.get(object_type="sports.booking", object_id=str(b.pk), action="booking.cancel_admin")
    assert log.reason == "Sick" and log.actor == world.admin


def test_sp9_admin_books_after_start_with_reason(world, api_client_for):
    user = world.guest(dates=(-1, 3))
    s = world.session(soon(-10), minutes=60)
    client = api_client_for(user=world.admin)
    r = client.post("/api/v1/bookings", {"session": s.pk, "user": user.pk}, format="json")
    assert r.status_code == 400 and r.json()["code"] == "reason_required"
    r = client.post("/api/v1/bookings", {"session": s.pk, "user": user.pk, "reason": "Came late"}, format="json")
    assert r.status_code == 201
    assert AuditLog.objects.filter(action="booking.create", reason="Came late", actor=world.admin).exists()


def test_sp9_worker_cannot_book_others(world, api_client_for):
    a, b = world.guest(), world.guest()
    r = api_client_for(user=a).post("/api/v1/bookings", {"session": world.session(world.at(1, 17)).pk, "user": b.pk},
                                    format="json")
    assert r.status_code == 403


# ---------------------------------------------------------------- SP11


def test_sp11_cancel_of_full_session_notifies_admin_and_instructor(world, api_client_for):
    s = world.session(world.at(1, 17), capacity=1)
    booked = world.worker(shift="NIGHT")
    waiting = world.worker(shift="NIGHT", name="Interested Person")
    b = world.book(booked, s)
    Interest.objects.create(session=s, user=waiting)
    assert api_client_for(user=booked).delete(f"/api/v1/bookings/{b.pk}").status_code == 200
    for recipient in (world.admin, world.instructor):
        n = Notification.objects.get(user=recipient, kind="seat_freed")
        assert n.payload["count"] == 1
        person = n.payload["interested"][0]
        assert person["full_name"] == "Interested Person"
        assert person["room_code"] == waiting.employee.stays.first().bed.room.code


def test_sp11_no_notification_when_session_was_not_full(world, api_client_for):
    s = world.session(world.at(1, 17), capacity=3)
    user = world.worker(shift="NIGHT")
    b = world.book(user, s)
    api_client_for(user=user).delete(f"/api/v1/bookings/{b.pk}")
    assert not Notification.objects.filter(kind="seat_freed", user=world.instructor).exists()


# ---------------------------------------------------------------- SP12


def test_sp12_shift_change_cancels_conflicting_bookings(world):
    user = world.worker(shift="DAY")
    evening = world.book(user, world.session(world.at(1, 21)))  # fine for a day worker
    morning = world.book(user, world.session(world.at(1, 6)))
    emp = user.employee
    emp.shift = "NIGHT"
    emp.save()
    cancelled = services.cancel_conflicting_bookings(emp, actor=world.admin, reason="Shift changed")
    assert {b.pk for b in cancelled} == {morning.pk, evening.pk}
    evening.refresh_from_db()
    assert evening.status == BookingStatus.CANCELLED and evening.cancel_reason.startswith("SP5")
    n = Notification.objects.get(user=user, kind="booking_auto_cancelled")
    assert n.payload["count"] == 2


def test_sp12_stay_shortened_cancels_bookings_outside(world):
    from apps.housing.models import Stay

    user = world.worker(shift="NIGHT", stay=(-2, 10))
    keep = world.book(user, world.session(world.at(1, 17)))
    drop = world.book(user, world.session(world.at(6, 17)))
    Stay.objects.filter(employee=user.employee).update(date_to=world.day(3))
    cancelled = services.cancel_conflicting_bookings(user.employee, reason="Early departure")
    assert [b.pk for b in cancelled] == [drop.pk]
    keep.refresh_from_db()
    assert keep.status == BookingStatus.BOOKED


def test_sp12_cancel_all_future_bookings_on_deactivation(world):
    user = world.worker(shift="NIGHT")
    past = world.book(user, world.session(world.at(-1, 17)))
    future = [world.book(user, world.session(world.at(d, 17))) for d in (1, 2)]
    cancelled = services.cancel_all_future_bookings(user, actor=world.admin, reason="Deactivated")
    assert {b.pk for b in cancelled} == {b.pk for b in future}
    past.refresh_from_db()
    assert past.status == BookingStatus.BOOKED
    assert AuditLog.objects.filter(action="booking.auto_cancel", object_id=str(future[0].pk)).exists()


# ---------------------------------------------------------------- SP13


def test_sp13_instructor_marks_within_window(world, api_client_for):
    s = world.session(soon(10), minutes=60)
    b = world.book(world.guest(), s)
    r = api_client_for(user=world.instructor).post(f"/api/v1/sessions/{s.pk}/attendance",
                                                   {"items": [{"booking": b.pk, "attendance": "attended"}]}, format="json")
    assert r.status_code == 200
    b.refresh_from_db()
    assert b.attendance == "attended"


def test_sp13_too_early_rejected(world, api_client_for):
    s = world.session(soon(60), minutes=60)
    b = world.book(world.guest(), s)
    r = api_client_for(user=world.instructor).post(f"/api/v1/sessions/{s.pk}/attendance",
                                                   {"items": [{"booking": b.pk, "attendance": "attended"}]}, format="json")
    assert r.status_code == 409 and r.json()["rule_code"] == "SP13"


def test_sp13_after_window_only_sport_admin_with_reason(world, api_client_for):
    s = world.session(soon(-300), minutes=60)  # ended 4 hours ago
    b = world.book(world.guest(), s)
    body = {"items": [{"booking": b.pk, "attendance": "no_show"}]}
    r = api_client_for(user=world.instructor).post(f"/api/v1/sessions/{s.pk}/attendance", body, format="json")
    assert r.status_code == 409 and r.json()["rule_code"] == "SP13"
    admin = api_client_for(user=world.admin)
    assert admin.post(f"/api/v1/sessions/{s.pk}/attendance", body, format="json").status_code == 400
    r = admin.post(f"/api/v1/sessions/{s.pk}/attendance", {**body, "reason": "Paper list"}, format="json")
    assert r.status_code == 200
    assert AuditLog.objects.filter(action="booking.attendance_late", reason="Paper list").exists()


def test_a7_instructor_sees_only_own_sections(world, api_client_for, user_factory):
    s = world.session(soon(10))
    other = user_factory(role="instructor")
    assert api_client_for(user=other).get(f"/api/v1/sessions/{s.pk}/roster").status_code == 404
    r = api_client_for(user=world.instructor).get(f"/api/v1/sessions/{s.pk}/roster")
    assert r.status_code == 200 and "bookings" in r.json()
    assert api_client_for(user=other).get("/api/v1/sections").json() == []


def test_sp14_noshow_counted_in_roster_flow(world):
    user = world.guest()
    world.book(user, world.session(world.at(-1, 17)), attendance="no_show")
    assert services.noshow_count(user, world.camp.pk, 30) == 1


# ---------------------------------------------------------------- SP15 / SP16


def test_sp15_capacity_decrease_keeps_bookings_and_returns_affected(world, api_client_for):
    s = world.session(world.at(1, 17), capacity=3)
    people = [world.worker(shift="NIGHT") for _ in range(3)]
    bookings = [world.book(p, s) for p in people]
    r = api_client_for(user=world.admin).patch(f"/api/v1/sessions/{s.pk}", {"capacity": 2, "reason": "Repair"}, format="json")
    assert r.status_code == 200
    assert [a["id"] for a in r.json()["affected"]] == [bookings[2].pk]
    assert Booking.objects.filter(session=s, status="booked").count() == 3
    newcomer = world.worker(shift="NIGHT")
    r = api_client_for(user=newcomer).post("/api/v1/bookings", {"session": s.pk}, format="json")
    assert r.json()["rule_code"] == "SP3"


def test_sp15_time_change_returns_all_and_notifies(world, api_client_for):
    s = world.session(world.at(1, 17))
    user = world.worker(shift="NIGHT")
    world.book(user, s)
    new_start = world.at(1, 16)
    r = api_client_for(user=world.admin).patch(
        f"/api/v1/sessions/{s.pk}", {"starts_at": new_start.isoformat(), "ends_at": (new_start + timedelta(hours=1)).isoformat()},
        format="json")
    assert r.status_code == 200 and len(r.json()["affected"]) == 1
    assert Notification.objects.filter(user=user, kind="session_changed").exists()


def test_sp16_layout_locked_while_future_bookings(world, api_client_for):
    s = world.session(world.at(1, 17))
    client = api_client_for(user=world.admin)
    new_layout = {"layout_template": "seats", "layout": {"seats": [{"code": "1"}, {"code": "2"}]}}
    world.book(world.guest(), s)
    r = client.patch(f"/api/v1/sport-objects/{world.obj.pk}", new_layout, format="json")
    assert r.status_code == 409 and r.json()["rule_code"] == "SP16"
    Booking.objects.filter(session=s).update(status=BookingStatus.CANCELLED)
    r = client.patch(f"/api/v1/sport-objects/{world.obj.pk}", new_layout, format="json")
    assert r.status_code == 200 and r.json()["capacity"] == 2
    s.refresh_from_db()
    assert s.capacity == 2


def test_sport_admin_limited_to_own_camps(world, api_client_for, user_factory):
    limited = user_factory(role="sport_admin")
    limited.sport_camps.add(world.other_camp)
    client = api_client_for(user=limited)
    assert client.patch(f"/api/v1/sport-objects/{world.obj.pk}", {"capacity": 5}, format="json").status_code == 404
    r = client.post("/api/v1/sport-objects", {"camp": world.camp.pk, "name": "Hall X"}, format="json")
    assert r.status_code == 403


def test_crud_writes_audit(world, api_client_for):
    client = api_client_for(user=world.admin)
    r = client.post("/api/v1/schedule-templates", {"section": world.section.pk, "weekday": 2, "start": "18:00", "end": "19:00"},
                    format="json")
    assert r.status_code == 201
    assert AuditLog.objects.filter(action="scheduletemplate.create", object_id=str(r.json()["id"])).exists()
    r = client.post(f"/api/v1/sections/{world.section.pk}/generate-sessions", {"weeks": 2}, format="json")
    assert r.status_code == 200 and r.json()["created"] == 2
    assert api_client_for(user=world.guest()).post("/api/v1/activity-types", {"name": "X"}, format="json").status_code == 403


# ---------------------------------------------------------------- SP17


def test_sp17_recurring_booking_reports_failed_days(world, api_client_for):
    user = world.worker(shift="DAY", stay=(0, 14))
    good, bad = [], []
    for d in range(1, 8):
        good.append(world.session(world.at(d, 20, 30)))  # after a day shift: allowed
        bad.append(world.session(world.at(d, 12)))  # during the shift: SP5
    weekdays = sorted({world.day(d).weekday() for d in range(1, 8)})
    r = api_client_for(user=user).post("/api/v1/bookings/recurring", {"section": world.section.pk, "weekdays": weekdays},
                                       format="json")
    assert r.status_code == 200
    data = r.json()
    assert {b["session"] for b in data["created"]} == {s.pk for s in good}
    assert {f["session_id"] for f in data["failed"]} == {s.pk for s in bad}
    assert all(f["rule_code"] == "SP5" for f in data["failed"])


def test_sp17_recurring_until_end_of_stay(world, api_client_for):
    user = world.worker(shift="NIGHT", stay=(0, 3))
    for d in range(1, 7):
        world.session(world.at(d, 17))
    weekdays = list(range(7))
    r = api_client_for(user=user).post("/api/v1/bookings/recurring", {"section": world.section.pk, "weekdays": weekdays},
                                       format="json")
    assert len(r.json()["created"]) == 3  # days 1..3, departure day inclusive


# ---------------------------------------------------------------- SP18


def test_sp18_offline_sync_idempotent_and_rejects_with_notification(world, api_client_for):
    ok_session = world.session(world.at(1, 17))
    full = world.session(world.at(2, 17), capacity=1)
    world.book(world.guest(), full)
    user = world.guest()
    client = api_client_for(user=user)
    body = {"items": [
        {"client_id": "c-1", "session": ok_session.pk, "created_at": soon(-60).isoformat()},
        {"client_id": "c-2", "session": full.pk},
    ]}
    r = client.post("/api/v1/bookings/sync", body, format="json")
    res = {x["client_id"]: x for x in r.json()["results"]}
    assert res["c-1"]["status"] == "booked" and res["c-1"]["booking"]["created_offline"] is True
    assert res["c-2"]["status"] == "rejected" and res["c-2"]["rule_code"] == "SP3"
    assert Notification.objects.filter(user=user, kind="booking_rejected").count() == 1
    # Repeat: same results, nothing new.
    r2 = client.post("/api/v1/bookings/sync", body, format="json")
    res2 = {x["client_id"]: x for x in r2.json()["results"]}
    assert res2["c-1"]["booking"]["id"] == res["c-1"]["booking"]["id"]
    assert res2["c-2"]["status"] == "rejected" and res2["c-2"]["rule_code"] == "SP3"
    assert Booking.objects.filter(user=user).count() == 2
    assert Notification.objects.filter(user=user, kind="booking_rejected").count() == 1


def test_sp18_offline_booking_made_before_start_is_accepted(world, api_client_for):
    s = world.session(soon(-5), minutes=60)  # started 5 minutes ago
    user = world.guest()
    r = api_client_for(user=user).post(
        "/api/v1/bookings/sync", {"items": [{"client_id": "x", "session": s.pk, "created_at": soon(-30).isoformat()}]},
        format="json")
    assert r.json()["results"][0]["status"] == "booked"


def test_my_bookings(world, api_client_for):
    user = world.guest()
    b = world.book(user, world.session(world.at(1, 17)))
    world.book(world.guest(), world.session(world.at(1, 12)))
    r = api_client_for(user=user).get("/api/v1/bookings/my")
    assert [x["id"] for x in r.json()] == [b.pk]
    assert r.json()[0]["session_info"]["section"]["id"] == world.section.pk
