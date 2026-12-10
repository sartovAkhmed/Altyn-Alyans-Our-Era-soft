"""Cards (free visit): the picked locker is stored with the booking; lockers with bookings cannot be removed (SP20)."""


def book(client, session, **extra):
    return client.post("/api/v1/bookings", {"session": session.pk, **extra}, format="json")


def test_cards_picked_locker_is_stored(world, api_client_for):
    s = world.session(world.at(1, 17))
    worker = api_client_for(user=world.worker(shift="NIGHT"))
    detail = worker.get(f"/api/v1/sessions/{s.pk}").json()
    assert detail["seats"] == ["1", "2", "3"] and detail["taken_seats"] == []
    r = book(worker, s, seat_code="2")
    assert r.status_code == 201 and r.json()["seat_code"] == "2"
    detail = worker.get(f"/api/v1/sessions/{s.pk}").json()
    assert detail["taken_seats"] == ["2"] and detail["booked"] == 1


def test_cards_locker_auto_assigned_and_taken_one_refused(world, api_client_for):
    s = world.session(world.at(1, 17))
    world.book(world.guest(), s, seat_code="1")
    r = book(api_client_for(user=world.worker(shift="NIGHT")), s)
    assert r.status_code == 201 and r.json()["seat_code"] == "2"
    r = book(api_client_for(user=world.worker(shift="NIGHT")), s, seat_code="2")
    assert r.status_code == 409 and r.json()["code"] == "seat_taken"
    r = book(api_client_for(user=world.worker(shift="NIGHT")), s, seat_code="9")
    assert r.status_code == 400 and r.json()["code"] == "invalid_seat"


def test_sp20_cards_cannot_remove_booked_locker(world, api_client_for):
    s = world.session(world.at(1, 17))
    world.book(world.guest(), s, seat_code="3")
    coach = api_client_for(user=world.instructor)
    r = coach.put(f"/api/v1/sessions/{s.pk}/layout", {"capacity": 2, "dry_run": True}, format="json")
    assert r.status_code == 409 and r.json()["rule_code"] == "SP20" and r.json()["params"]["seats"] == ["3"]
    r = coach.put(f"/api/v1/sessions/{s.pk}/layout", {"capacity": 5}, format="json")
    assert r.status_code == 200 and r.json()["session"]["seats"] == ["1", "2", "3", "4", "5"]
