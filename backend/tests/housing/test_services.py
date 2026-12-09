"""Housing services and API on the seeded materials (data-driven: no hardcoded tab numbers or room codes)."""

from datetime import date, timedelta

import pytest

from apps.audit.models import AuditLog
from apps.camps.models import Bed, Building, Camp, Floor, Room
from apps.core.exceptions import RuleViolation
from apps.housing import services
from apps.housing.models import GuestBooking, GuestBookingStatus, PendingDecision, Stay, StayStatus
from apps.staff.models import Employee

D1 = date(2027, 3, 20)  # after the last shift list: every bed is free
D2 = D1 + timedelta(days=15)


def free_bed(**filters):
    return Bed.objects.filter(room__status="active", **filters).select_related("room__floor__building").order_by(
        "code").first()


def worker(**filters):
    return Employee.objects.filter(is_active=True, **filters).select_related("department").order_by("tab_number").first()


def employee_without_bed(**filters):
    return Employee.objects.filter(is_active=True, beds_as_a__isnull=True, beds_as_b__isnull=True, **filters).order_by(
        "tab_number").first()


def make_employee(camp, sex="M", shift="DAY", category="WORKER", tab="T-1", department=None):
    return Employee.objects.create(tab_number=tab, full_name=f"Тест {tab}", sex=sex, camp=camp, shift=shift,
                                   category=category, department=department)


@pytest.fixture
def admin_client(api_client_for):
    return api_client_for(role="superadmin")


def assign(client, person, bed, d1=D1, d2=D2, reason=""):
    ptype = "employee" if isinstance(person, Employee) else "guest"
    return client.post("/api/v1/stays/assign", {"person": {"type": ptype, "id": person.id}, "bed_id": bed.id,
                                                "date_from": d1.isoformat(), "date_to": d2.isoformat(),
                                                "reason": reason}, format="json")


# --------------------------------------------------------------------------- hard rules through the API
def test_h4_women_only_on_female_floor(admin_client, materials_db):
    fem_bed = free_bed(room__floor__is_female=True)
    camp = fem_bed.room.floor.building.camp
    male_bed = free_bed(room__floor__is_female=False, room__floor__building__camp=camp, partner_a__isnull=True)
    woman = make_employee(camp, sex="F")
    man = make_employee(camp, sex="M", tab="T-2")
    resp = assign(admin_client, woman, male_bed, reason="test")
    assert resp.status_code == 409 and resp.json()["rule_code"] == "H4"
    resp = assign(admin_client, man, fem_bed, reason="test")
    assert resp.status_code == 409 and resp.json()["rule_code"] == "H4"
    resp = assign(admin_client, woman, fem_bed, reason="test")
    assert resp.status_code == 201, resp.json()


def test_h1_bed_in_other_camp_rejected(admin_client, materials_db):
    camps = list(Camp.objects.order_by("id")[:2])
    emp = make_employee(camps[0])
    bed = free_bed(room__floor__building__camp=camps[1], room__floor__is_female=False)
    resp = assign(admin_client, emp, bed, reason="x")
    assert resp.status_code == 409 and resp.json()["rule_code"] == "H1"


def test_h5_repair_room_rejected(admin_client, materials_db):
    bed = Bed.objects.filter(room__status="repair", room__floor__is_female=False).select_related(
        "room__floor__building").first()
    if bed is None:
        room = Room.objects.filter(floor__is_female=False).first()
        room.status = "repair"
        room.save()
        bed = room.beds.first()
    emp = make_employee(bed.room.floor.building.camp)
    resp = assign(admin_client, emp, bed, reason="x")
    assert resp.status_code == 409 and resp.json()["rule_code"] == "H5"


def test_h7_overlapping_stay_rejected_and_db_constraint_translated(admin_client, materials_db):
    bed = free_bed(partner_a__isnull=True, room__floor__is_female=False)
    camp = bed.room.floor.building.camp
    a, b = make_employee(camp, tab="T-1"), make_employee(camp, tab="T-2")
    assert assign(admin_client, a, bed, reason="x").status_code == 201
    resp = assign(admin_client, b, bed, D1 + timedelta(days=3), D2 + timedelta(days=3), reason="x")
    assert resp.status_code == 409 and resp.json()["rule_code"] == "H7"
    # checkout day is free for the next person (half-open interval)
    assert assign(admin_client, b, bed, D2, D2 + timedelta(days=5), reason="x").status_code == 201
    # the database EXCLUDE constraint is translated to H7 as well
    stay = Stay(bed=bed, employee=b, date_from=D1, date_to=D1 + timedelta(days=1), status=StayStatus.CONFIRMED)
    with pytest.raises(RuleViolation) as exc:
        services._save_stay(stay)
    assert exc.value.rule_code == "H7"


def test_h2_day_and_night_not_in_one_room(admin_client, materials_db):
    room = Room.objects.filter(status="active", floor__is_female=False, capacity__gte=2, beds__partner_a__isnull=True) \
        .exclude(beds__partner_a__isnull=False).order_by("code").first()
    beds = list(room.beds.order_by("number"))
    camp = room.floor.building.camp
    day = make_employee(camp, shift="DAY", tab="T-1")
    night = make_employee(camp, shift="NIGHT", tab="T-2")
    assert assign(admin_client, day, beds[0], reason="x").status_code == 201
    resp = assign(admin_client, night, beds[1], reason="x")
    assert resp.status_code == 409 and resp.json()["rule_code"] == "H2"
    # date-aware: after the day worker leaves, the night worker may live there
    assert assign(admin_client, night, beds[1], D2, D2 + timedelta(days=5), reason="x").status_code == 201


def test_h8_room_capacity_never_exceeded(admin_client, materials_db):
    room = Room.objects.filter(status="active", floor__is_female=False, capacity=2).exclude(
        beds__partner_a__isnull=False).order_by("code").first()
    room.capacity = 1  # data change: room now holds one person although it has two beds
    room.save()
    beds = list(room.beds.order_by("number"))
    camp = room.floor.building.camp
    a, b = make_employee(camp, tab="T-1"), make_employee(camp, tab="T-2")
    assert assign(admin_client, a, beds[0], reason="x").status_code == 201
    resp = assign(admin_client, b, beds[1], reason="x")
    assert resp.status_code == 409 and resp.json()["rule_code"] == "H8"


def test_h3_employee_with_free_own_bed_gets_only_it(admin_client, materials_db):
    own = free_bed(partner_a__isnull=False, room__floor__is_female=False)
    emp = own.partner_a
    other = free_bed(partner_a__isnull=True, room__floor__is_female=False,
                     room__floor__building__camp=own.room.floor.building.camp)
    resp = assign(admin_client, emp, other, reason="x")
    assert resp.status_code == 409 and resp.json()["rule_code"] == "H3"
    assert assign(admin_client, emp, own).status_code == 201


def test_h6_woman_without_female_floor_goes_to_pending(materials_db, user_factory):
    camp = Camp.objects.exclude(buildings__floors__is_female=True).first()
    if camp is None:
        Floor.objects.filter(is_female=True).update(is_female=False)
        camp = Camp.objects.first()
    woman = make_employee(camp, sex="F")
    outcome = services.allocate_employees([(woman, D1, D2)], user_factory(role="superadmin"))
    assert not outcome.stays and len(outcome.decisions) == 1
    d = outcome.decisions[0]
    assert d.rule_code == "H6" and d.reason["code"] == "no_beds_female"
    assert "20.03.2027" in d.reason["text"]


# --------------------------------------------------------------------------- soft rules and actions
def test_s3_soft_violation_requires_reason_on_move(admin_client, materials_db):
    single = free_bed(room__capacity=1, partner_a__isnull=True, room__floor__is_female=False)
    if single is None:
        pytest.skip("no free single room in data")
    camp = single.room.floor.building.camp
    double = free_bed(room__capacity__gte=2, partner_a__isnull=True, room__floor__is_female=False,
                      room__floor__building__camp=camp)
    emp = make_employee(camp, category="WORKER")
    stay_id = assign(admin_client, emp, double, reason="x").json()["id"]
    resp = admin_client.post("/api/v1/stays/move", {"stay_id": stay_id, "bed_id": single.id}, format="json")
    assert resp.status_code == 400 and resp.json()["code"] == "reason_required"
    assert any(w["rule_code"] == "S3" for w in resp.json()["params"]["warnings"])
    resp = admin_client.post("/api/v1/stays/move", {"stay_id": stay_id, "bed_id": single.id, "reason": "временно"},
                             format="json")
    assert resp.status_code == 200 and resp.json()["bed"]["id"] == single.id
    assert AuditLog.objects.filter(action="stay.move", object_id=str(stay_id)).exists()


def test_s6_newcomer_prefers_unassigned_beds(materials_db, user_factory):
    camp = Camp.objects.order_by("id").first()
    emp = make_employee(camp, tab="T-9")
    outcome = services.allocate_employees([(emp, D1, D2)], user_factory(role="superadmin"))
    assert len(outcome.stays) == 1
    assert not outcome.stays[0].bed.is_assigned


def test_stays_check_dry_run_and_candidates(admin_client, materials_db):
    fem_bed = free_bed(room__floor__is_female=True)
    camp = fem_bed.room.floor.building.camp
    woman = make_employee(camp, sex="F")
    resp = admin_client.post("/api/v1/stays/check", {"person": {"type": "employee", "id": woman.id}, "bed_id": fem_bed.id,
                                                     "date_from": D1.isoformat(), "date_to": D2.isoformat()},
                             format="json")
    assert resp.status_code == 200 and resp.json()["ok"] is True
    assert not Stay.objects.filter(employee=woman).exists()
    resp = admin_client.get("/api/v1/candidates", {"person_type": "employee", "person_id": woman.id,
                                                   "date_from": D1.isoformat(), "date_to": D2.isoformat(),
                                                   "floor": fem_bed.room.floor_id})
    assert resp.status_code == 200
    assert any(c["ok"] and c["bed_id"] == fem_bed.id for c in resp.json())
    resp = admin_client.get(f"/api/v1/beds/{fem_bed.id}/candidates-for",
                            {"person_type": "employee", "person_id": woman.id, "date_from": D1.isoformat(),
                             "date_to": D2.isoformat()})
    assert resp.status_code == 200 and len(resp.json()) == 1


def test_confirm_bulk_skips_contested(admin_client, materials_db, user_factory):
    camp = Camp.objects.order_by("id").first()
    emps = [make_employee(camp, tab=f"T-{i}") for i in range(3)]
    outcome = services.allocate_employees([(e, D1, D2) for e in emps], user_factory(role="superadmin"))
    contested = outcome.stays[0]
    contested.reason = {**contested.reason, "contested": True}
    contested.save()
    resp = admin_client.post("/api/v1/stays/confirm-bulk", {}, format="json")
    assert resp.status_code == 200
    contested.refresh_from_db()
    assert contested.status == StayStatus.PROPOSED
    assert Stay.objects.filter(id__in=[s.id for s in outcome.stays[1:]], status=StayStatus.CONFIRMED).count() == 2
    resp = admin_client.post(f"/api/v1/stays/{contested.id}/confirm")
    assert resp.status_code == 200 and resp.json()["status"] == "confirmed"


def test_checkout_extend_cancel(admin_client, materials_db, user_factory):
    bed = free_bed(partner_a__isnull=True, room__floor__is_female=False)
    camp = bed.room.floor.building.camp
    a, b = make_employee(camp, tab="T-1"), make_employee(camp, tab="T-2")
    stay_id = assign(admin_client, a, bed, reason="x").json()["id"]
    assign(admin_client, b, bed, D2 + timedelta(days=2), D2 + timedelta(days=9), reason="x")
    # extend into the next stay -> H7
    resp = admin_client.post(f"/api/v1/stays/{stay_id}/extend", {"date_to": (D2 + timedelta(days=5)).isoformat()},
                             format="json")
    assert resp.status_code == 409 and resp.json()["rule_code"] == "H7"
    resp = admin_client.post(f"/api/v1/stays/{stay_id}/extend", {"date_to": (D2 + timedelta(days=2)).isoformat()},
                             format="json")
    assert resp.status_code == 200
    resp = admin_client.post(f"/api/v1/stays/{stay_id}/checkout", {"date": (D1 + timedelta(days=3)).isoformat(),
                                                                    "reason": "досрочно"}, format="json")
    assert resp.status_code == 200 and resp.json()["date_to"] == (D1 + timedelta(days=3)).isoformat()
    # cancel a proposal -> person back to 'Требует решения'
    c = make_employee(camp, tab="T-3")
    outcome = services.allocate_employees([(c, D1, D2)], user_factory(role="superadmin"))
    resp = admin_client.post(f"/api/v1/stays/{outcome.stays[0].id}/cancel", {"reason": "не подходит"}, format="json")
    assert resp.status_code == 200 and resp.json()["status"] == "cancelled"
    decisions = admin_client.get("/api/v1/pending-decisions").json()
    mine = [d for d in decisions if d["person"]["id"] == c.id]
    assert mine and mine[0]["reason"]["code"] == "cancelled_proposal"
    resp = admin_client.post(f"/api/v1/pending-decisions/{mine[0]['id']}/resolve", {"resolution": "ok"}, format="json")
    assert resp.status_code == 200 and resp.json()["resolved_at"]


def test_move_split_from_date(admin_client, materials_db):
    beds = list(Bed.objects.filter(room__status="active", partner_a__isnull=True, room__floor__is_female=False)
                .select_related("room__floor__building").order_by("code")[:2])
    camp = beds[0].room.floor.building.camp
    beds = [b for b in beds if b.room.floor.building.camp == camp]
    emp = make_employee(camp)
    stay_id = assign(admin_client, emp, beds[0], reason="x").json()["id"]
    mid = D1 + timedelta(days=5)
    resp = admin_client.post("/api/v1/stays/move", {"stay_id": stay_id, "bed_id": beds[-1].id,
                                                    "date_from": mid.isoformat(), "reason": "x"}, format="json")
    assert resp.status_code == 200
    assert resp.json()["date_from"] == mid.isoformat()
    assert Stay.objects.get(pk=stay_id).date_to == mid


# --------------------------------------------------------------------------- read models
def test_floor_map_states(admin_client, materials_db):
    stay = Stay.objects.filter(status=StayStatus.CONFIRMED, employee__isnull=False).select_related(
        "bed__room__floor").order_by("id").first()
    on = stay.date_from
    resp = admin_client.get(f"/api/v1/floors/{stay.bed.room.floor_id}/map", {"date": on.isoformat()})
    assert resp.status_code == 200
    body = resp.json()
    beds = {b["id"]: b for r in body["rooms"] for b in r["beds"]}
    assert beds[stay.bed_id]["state"] == "occupied"
    assert beds[stay.bed_id]["stay"]["person"]["id"] == stay.employee_id
    states = {b["state"] for b in beds.values()}
    assert states <= {"free", "occupied", "partner_away", "guest", "repair"}
    far = admin_client.get(f"/api/v1/floors/{stay.bed.room.floor_id}/map", {"date": D1.isoformat()}).json()
    far_states = {b["state"] for r in far["rooms"] for b in r["beds"]}
    assert "occupied" not in far_states


def test_bed_card_and_timeline(admin_client, materials_db):
    stay = Stay.objects.filter(status=StayStatus.CONFIRMED).select_related("bed").order_by("id").first()
    card = admin_client.get(f"/api/v1/beds/{stay.bed_id}/card", {"date": stay.date_from.isoformat()}).json()
    assert card["current"]["id"] == stay.id and "partners" in card and "history" in card
    camp_id = stay.bed.room.floor.building.camp_id
    tl = admin_client.get("/api/v1/timeline", {"camp": camp_id, "from": stay.date_from.isoformat(),
                                               "to": (stay.date_from + timedelta(days=10)).isoformat()}).json()
    assert any(i["stay_id"] == stay.id for i in tl["items"])
    assert {"beds", "items", "shortages"} <= set(tl)


def test_my_bed_for_worker(api_client_for, materials_db):
    stay = Stay.objects.filter(status=StayStatus.CONFIRMED, employee__isnull=False).select_related("employee").order_by(
        "id").first()
    client = api_client_for(role="worker", employee=stay.employee)
    body = client.get("/api/v1/my/bed", {"date": stay.date_from.isoformat()}).json()
    assert body["stay"]["id"] == stay.id
    assert "roommates" in body and "partner" in body
    # Pass screen data: the worker's own profile.
    assert body["me"]["type"] == "employee" and body["me"]["tab_number"] == stay.employee.tab_number
    assert "shift" in body["me"] and "rotation_group" in body["me"]


def test_my_bed_for_guest_has_own_profile(api_client_for, materials_db):
    g = _guest("T-G-ME", org="ТестОрг")
    client = api_client_for(role="guest", guest_booking=g)
    body = client.get("/api/v1/my/bed", {"date": D1.isoformat()}).json()
    assert body["me"]["type"] == "guest" and body["me"]["external_id"] == "T-G-ME"
    assert body["me"]["organization"] == "ТестОрг" and body["me"]["date_from"] == D1.isoformat()


def test_my_floor_is_anonymized_and_marks_own_bed(api_client_for, materials_db):
    stay = Stay.objects.filter(status=StayStatus.CONFIRMED, employee__isnull=False).select_related("employee").order_by(
        "id").first()
    client = api_client_for(role="worker", employee=stay.employee)
    body = client.get("/api/v1/my/floor", {"date": stay.date_from.isoformat()}).json()
    assert body["my_bed_id"] == stay.bed_id
    beds = [b for r in body["rooms"] for b in r["beds"]]
    assert [b["id"] for b in beds if b["mine"]] == [stay.bed_id]
    # Nothing about other people: no stays, partners or names anywhere.
    assert all(b["stay"] is None and b["next_stay"] is None and b["partners"] == [] for b in beds)
    assert stay.employee.full_name not in str(body)


def test_my_floor_without_bed_is_null(api_client_for, materials_db):
    emp = make_employee(Camp.objects.order_by("id").first(), tab="T-NOBED")
    client = api_client_for(role="worker", employee=emp)
    assert client.get("/api/v1/my/floor").json()["floor"] is None


# --------------------------------------------------------------------------- guests (RULES 1.5)
def _guest(ext, sex="M", org="ТестОрг", d1=D1, d2=D2, camp=None):
    return GuestBooking.objects.create(external_id=ext, full_name=f"Гость {ext}", sex=sex, organization=org,
                                       date_from=d1, date_to=d2, camp=camp)


def test_h4_guest_women_options_only_female_floor(admin_client, materials_db):
    g = _guest("T-G1", sex="F")
    opts = admin_client.get(f"/api/v1/guest-bookings/{g.id}/options").json()
    assert opts
    bed_ids = [o["bed_id"] for o in opts]
    assert not Bed.objects.filter(id__in=bed_ids, room__floor__is_female=False).exists()


def test_s1_guest_men_default_guest_building(admin_client, materials_db):
    g = _guest("T-G2")
    opts = admin_client.get(f"/api/v1/guest-bookings/{g.id}/options").json()
    guest_buildings = set(Building.objects.filter(is_guest_default=True).values_list("code", flat=True))
    assert opts[0]["building_code"] in guest_buildings
    resp = admin_client.post(f"/api/v1/guest-bookings/{g.id}/assign", {"bed_id": opts[0]["bed_id"]}, format="json")
    assert resp.status_code == 201
    g.refresh_from_db()
    assert g.status == GuestBookingStatus.ASSIGNED and g.camp_id is not None


def test_guest_group_placed_in_adjacent_rooms(admin_client, materials_db):
    camp_id = services.default_guest_camp_id()
    group = [_guest(f"T-G{i}", org="Группа") for i in range(10, 16)]
    resp = admin_client.post("/api/v1/guest-bookings/assign-group",
                             {"booking_ids": [g.id for g in group], "camp": camp_id}, format="json")
    assert resp.status_code == 201, resp.json()
    stays = resp.json()["stays"]
    assert len(stays) == 6
    rooms = {s["bed"]["room_code"] for s in stays}
    capacity = sum(Room.objects.get(code=c).capacity for c in rooms)
    assert capacity - len(stays) < max(Room.objects.get(code=c).capacity for c in rooms)  # rooms filled, not scattered


def test_guest_shortage_blocks_booking(admin_client, materials_db):
    camp_id = services.default_guest_camp_id()
    free = services.guest_shortage(D1, D1 + timedelta(days=1), camp_id)[0]
    n = free["total_free"] - free["female_free"] + 1  # one more man than free guest beds
    for i in range(n):
        _guest(f"T-S{i}", org="Много")
    rows = admin_client.get("/api/v1/guest-bookings/shortage", {"from": D1.isoformat(),
                                                                "to": (D1 + timedelta(days=2)).isoformat()}).json()
    assert rows[0]["missing"] == 1
    result = services.refresh_guest_blocking(camp_id)
    assert result["blocked"] == 1
    blocked = GuestBooking.objects.get(status=GuestBookingStatus.BLOCKED)
    assert blocked.block_reason["code"] == "guest_shortage"
    assert PendingDecision.objects.filter(guest_booking=blocked, kind="guest_shortage").exists()
    tl = admin_client.get("/api/v1/timeline", {"camp": camp_id, "from": D1.isoformat(),
                                               "to": (D1 + timedelta(days=2)).isoformat()}).json()
    assert any(s["kind"] == "guest" and s["missing"] == 1 for s in tl["shortages"])


def test_guest_crud_and_reissue_code(admin_client, materials_db):
    resp = admin_client.post("/api/v1/guest-bookings", {"full_name": "Новый Гость", "sex": "М", "organization": "Орг",
                                                        "date_from": D1.isoformat(), "date_to": D2.isoformat()},
                             format="json")
    assert resp.status_code == 201, resp.json()
    gid = resp.json()["id"]
    code = admin_client.post(f"/api/v1/guest-bookings/{gid}/reissue-code").json()["code"]
    assert len(code) == 6 and code.isdigit()
    assert admin_client.delete(f"/api/v1/guest-bookings/{gid}").status_code == 204
    assert GuestBooking.objects.get(pk=gid).status == GuestBookingStatus.CANCELLED


# --------------------------------------------------------------------------- cross-app API
def test_release_employee_closes_and_cancels(materials_db, user_factory):
    stay = Stay.objects.filter(status=StayStatus.CONFIRMED, employee__isnull=False).order_by("id").first()
    mid = stay.date_from + timedelta(days=1)
    future = Stay.objects.create(bed=stay.bed, employee=stay.employee, date_from=D1, date_to=D2,
                                 status=StayStatus.PROPOSED)
    services.release_employee(stay.employee, mid, user_factory(role="superadmin"), "уволен")
    stay.refresh_from_db()
    future.refresh_from_db()
    assert stay.date_to == mid and future.status == StayStatus.CANCELLED


def test_h5_room_repair_sends_occupants_to_pending(materials_db, user_factory):
    stay = Stay.objects.filter(status=StayStatus.CONFIRMED, employee__isnull=False, date_to__gt=services.today()) \
        .select_related("bed__room__floor__building").order_by("id").first()
    room = stay.bed.room
    proposal = Stay.objects.create(bed=stay.bed, employee=stay.employee, date_from=D1, date_to=D2,
                                   status=StayStatus.PROPOSED)
    room.status = "repair"
    room.save()
    decisions = services.handle_room_repair(room, user_factory(role="superadmin"))
    proposal.refresh_from_db()
    assert proposal.status == StayStatus.CANCELLED
    assert any(d.kind == "repair" and d.employee_id == stay.employee_id for d in decisions)


# --------------------------------------------------------------------------- access (A6) and rules config
def test_a6_commandant_sees_only_own_camp(api_client_for, materials_db):
    camps = list(Camp.objects.order_by("id")[:2])
    client = api_client_for(role="commandant", camp=camps[0])
    other_floor = Floor.objects.filter(building__camp=camps[1]).first()
    own_floor = Floor.objects.filter(building__camp=camps[0]).first()
    assert client.get(f"/api/v1/floors/{other_floor.id}/map").status_code == 404
    assert client.get(f"/api/v1/floors/{own_floor.id}/map").status_code == 200
    stays = client.get("/api/v1/stays", {"page_size": 500}).json()["results"]
    assert stays and all(s["bed"]["camp_id"] == camps[0].id for s in stays)
    other_bed = Bed.objects.filter(room__floor__building__camp=camps[1]).first()
    assert client.get(f"/api/v1/beds/{other_bed.id}/card").status_code == 404
    assert api_client_for(role="worker").get("/api/v1/stays").status_code == 403


def test_rules_patch_superadmin_only(api_client_for, materials_db):
    commandant = api_client_for(role="commandant", camp=Camp.objects.first())
    assert commandant.get("/api/v1/rules").status_code == 200
    assert commandant.patch("/api/v1/rules/S1", {"weight": 1}, format="json").status_code == 403
    admin = api_client_for(role="superadmin")
    resp = admin.patch("/api/v1/rules/S1", {"is_hard": True, "weight": 50}, format="json")
    assert resp.status_code == 200 and resp.json()["is_hard"] is True
    assert AuditLog.objects.filter(action="rule.update").exists()


def test_demo_bed_states_cover_every_state(materials_db):
    """Demo floor for the 3D views: partner on shift, booked, pending and repair all appear on one floor."""
    from collections import Counter

    from apps.accounts.models import Role, User

    actor = User.objects.create(username="demo_admin_t", role=Role.SUPERADMIN)
    first = Stay.objects.exclude(status=StayStatus.CANCELLED).order_by("date_from").first()
    on = first.date_from + timedelta(days=1)
    current = Stay.objects.exclude(status=StayStatus.CANCELLED).filter(date_from__lte=on, date_to__gt=on, employee__isnull=False)
    floor_id = Counter(current.values_list("bed__room__floor_id", flat=True)).most_common(1)[0][0]
    floor = Floor.objects.get(pk=floor_id)
    done = services.seed_demo_bed_states(floor, actor, on=on)
    beds = [b for r in services.floor_map(floor, on)["rooms"] for b in r["beds"]]
    states = {b["state"] for b in beds}
    assert "repair" in states, done
    assert any(b["booked"] for b in beds), done
    assert any(b["pending"] for b in beds), done
    assert states & {"partner_away", "free"}, done
    assert AuditLog.objects.filter(action="stay.checkout").exists()
