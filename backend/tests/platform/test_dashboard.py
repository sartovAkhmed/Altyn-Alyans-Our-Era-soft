import pytest

pytestmark = pytest.mark.django_db

KEYS = {"occupancy", "arrivals_7d", "pending", "sport_today", "recent_audit", "occupancy_30d", "sport_weekly", "import_funnel"}


def test_dashboard_shape(admin_client):
    r = admin_client.get("/api/v1/dashboard")
    assert r.status_code == 200 and KEYS <= set(r.data)
    assert {"camp_id", "camp", "building", "beds", "occupied", "free"} <= set(r.data["occupancy"][0])
    assert len(r.data["arrivals_7d"]) == 7 and {"date", "arrivals", "departures"} == set(r.data["arrivals_7d"][0])
    assert {"total", "by_kind"} == set(r.data["pending"])
    assert len(r.data["occupancy_30d"]) == 30 and {"date", "occupied", "total"} == set(r.data["occupancy_30d"][0])
    assert r.data["sport_weekly"] and {"week", "attended", "no_show"} == set(r.data["sport_weekly"][0])
    assert {"uploaded", "allocated", "pending"} == set(r.data["import_funnel"])


def test_dashboard_for_date_uses_seeded_stays(admin_client):
    from apps.housing.models import Stay

    stay = Stay.objects.exclude(status="cancelled").order_by("date_from").first()
    r = admin_client.get(f"/api/v1/dashboard?date={stay.date_from.isoformat()}")
    assert r.status_code == 200 and sum(o["occupied"] for o in r.data["occupancy"]) >= 1
    assert r.data["occupancy_30d"][0]["occupied"] >= 1
    assert r.data["arrivals_7d"][0]["date"] == stay.date_from.isoformat()
    assert r.data["arrivals_7d"][0]["arrivals"] >= 1
    assert admin_client.get("/api/v1/dashboard?date=garbage").status_code == 400


def test_a6_dashboard_camp_scope_and_filter(commandant_client, admin_client, commandant, camps):
    r = commandant_client.get("/api/v1/dashboard")
    assert {o["camp_id"] for o in r.data["occupancy"]} == {commandant.camp_id}
    assert commandant_client.get(f"/api/v1/dashboard?camp={camps[1].pk}").data["occupancy"] == []
    assert {o["camp_id"] for o in admin_client.get(f"/api/v1/dashboard?camp={camps[1].pk}").data["occupancy"]} == {camps[1].pk}


def test_dashboard_is_efficient(admin_client, django_assert_max_num_queries):
    with django_assert_max_num_queries(30):
        assert admin_client.get("/api/v1/dashboard").status_code == 200


def test_search(admin_client, commandant_client, commandant):
    from apps.camps.models import Room
    from apps.housing.models import GuestBooking
    from apps.staff.models import Employee

    emp = Employee.objects.filter(camp=commandant.camp).first()
    r = admin_client.get(f"/api/v1/search?q={emp.tab_number}")
    assert r.status_code == 200 and {"people", "rooms", "bookings"} == set(r.data)
    assert emp.tab_number in [p["tab_number"] for p in r.data["people"]] and "bed_code" in r.data["people"][0]
    room = Room.objects.first()
    assert room.pk in [x["id"] for x in admin_client.get(f"/api/v1/search?q={room.code}").data["rooms"]]
    g = GuestBooking.objects.first()
    assert g.external_id in [b["external_id"] for b in admin_client.get(f"/api/v1/search?q={g.external_id}").data["bookings"]]
    assert admin_client.get("/api/v1/search?q=a").data == {"people": [], "rooms": [], "bookings": []}
    mine = commandant_client.get(f"/api/v1/search?q={emp.tab_number}").data["people"]
    assert emp.tab_number in [p["tab_number"] for p in mine]
