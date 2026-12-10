"""A single bed under repair or broken (H5 for a bed) and the commandant's access to structure editing (A6)."""

from datetime import date

import pytest

from apps.audit.models import AuditLog
from apps.camps.models import Bed, Building, Floor, Room
from apps.housing import engine as eng
from apps.housing.models import PendingDecision

pytestmark = pytest.mark.django_db


def test_h5_bed_status_repair_and_back_is_logged(commandant_client, structure, commandant):
    bed = structure[3][1]
    r = commandant_client.post(f"/api/v1/beds/{bed.pk}/set-status", {"status": "broken", "reason": "leg"}, format="json")
    assert r.status_code == 200, r.data
    assert r.data["status"] == "broken"
    log = AuditLog.objects.get(action="bed.set_status", object_id=str(bed.pk))
    assert (log.before, log.after, log.reason, log.actor) == ({"status": "active"}, {"status": "broken"}, "leg", commandant)
    r = commandant_client.post(f"/api/v1/beds/{bed.pk}/set-status", {"status": "active"}, format="json")
    assert r.status_code == 200 and r.data["status"] == "active"
    assert AuditLog.objects.filter(action="bed.set_status", object_id=str(bed.pk)).count() == 2
    assert commandant_client.post(f"/api/v1/beds/{bed.pk}/set-status", {"status": "bogus"}, format="json").status_code == 400


def test_h5_bed_out_of_service_sends_residents_to_decisions(commandant_client, structure, future_stay):
    bed = structure[3][0]
    r = commandant_client.post(f"/api/v1/beds/{bed.pk}/set-status", {"status": "repair"}, format="json")
    assert r.status_code == 200
    d = PendingDecision.objects.get(employee=future_stay.employee, resolved_at__isnull=True)
    assert d.rule_code == "H5" and d.reason["code"] == "bed_repair"


def test_h5_bed_status_shows_on_the_floor_map(commandant_client, structure):
    building, floor, room, beds = structure
    commandant_client.post(f"/api/v1/beds/{beds[1].pk}/set-status", {"status": "broken"}, format="json")
    r = commandant_client.get(f"/api/v1/floors/{floor.pk}/map")
    got = {b["id"]: (b["state"], b["status"]) for b in r.data["rooms"][0]["beds"]}
    assert got == {beds[0].pk: ("free", "active"), beds[1].pk: ("repair", "broken")}


def test_h5_bed_under_repair_rejected_by_engine():
    def mk(bed_active):
        return eng.BedIn(id=1, code="X-101-1", room_id=1, room_code="X-101", room_capacity=2, room_active=True,
                         bed_active=bed_active, floor_id=1, floor_is_female=False, building_id=1, building_code="X",
                         camp_id=1)

    person = eng.PersonIn(key="employee:1", kind="employee", id=1, sex="M", camp_id=1, tab_number="1", shift="DAY",
                          category="WORKER", department_id=1, rotation_letter="А", own_bed_ids=(), is_newcomer=True)
    d1, d2 = date(2026, 12, 12), date(2026, 12, 20)
    broken = mk(False)
    res = eng.check_bed(person, broken, d1, d2, eng.Context(beds=[broken], stays=()))
    assert [(m.rule_code, m.code) for m in res.violations] == [("H5", "H5_bed")]
    ok = mk(True)
    assert not eng.check_bed(person, ok, d1, d2, eng.Context(beds=[ok], stays=())).violations


def test_h5_assign_to_broken_bed_is_refused(admin_client, structure, employee):
    bed = structure[3][0]
    Bed.objects.filter(pk=bed.pk).update(status="broken")
    r = admin_client.post("/api/v1/stays/assign", {"person": {"type": "employee", "id": employee.pk}, "bed_id": bed.pk,
                                                  "date_from": "2027-02-01", "date_to": "2027-02-10", "reason": "x"},
                          format="json")
    assert r.status_code == 409 and r.json()["rule_code"] == "H5"


def test_a6_commandant_edits_structure_only_in_own_camp(commandant_client, camps):
    foreign = Building.objects.filter(camp=camps[1]).first()
    floor = Floor.objects.filter(building=foreign).first()
    room = Room.objects.filter(floor=floor).first()
    bed = Bed.objects.filter(room=room).first()
    assert commandant_client.get(f"/api/v1/floors?building={foreign.pk}").data == []
    assert commandant_client.post("/api/v1/floors", {"building": foreign.pk, "number": 99}, format="json").status_code == 404
    assert commandant_client.patch(f"/api/v1/floors/{floor.pk}", {"is_female": True}, format="json").status_code == 404
    assert commandant_client.post("/api/v1/rooms", {"floor": floor.pk, "code": "ZZ-1", "capacity": 1},
                                  format="json").status_code == 404
    assert commandant_client.post(f"/api/v1/rooms/{room.pk}/set-status", {"status": "repair"}, format="json").status_code == 404
    assert commandant_client.post(f"/api/v1/beds/{bed.pk}/set-status", {"status": "broken"}, format="json").status_code == 404
    assert commandant_client.get(f"/api/v1/floors/{floor.pk}/map").status_code in (403, 404)
    bed.refresh_from_db()
    assert bed.status == "active"


def test_a6_commandant_edits_own_camp_floor_and_room(commandant_client, structure, commandant):
    building, floor, room, beds = structure
    r = commandant_client.patch(f"/api/v1/floors/{floor.pk}", {"is_female": True, "number": 3}, format="json")
    assert r.status_code == 200 and (r.data["number"], r.data["is_female"]) == (3, True)
    r = commandant_client.patch(f"/api/v1/rooms/{room.pk}", {"code": "T-1-301"}, format="json")
    assert r.status_code == 200 and r.data["code"] == "T-1-301"
    assert AuditLog.objects.filter(action="floor.update", object_id=str(floor.pk), actor=commandant).exists()
    assert AuditLog.objects.filter(action="room.update", object_id=str(room.pk), actor=commandant).exists()


def test_h4_floor_with_men_cannot_become_female(commandant_client, structure, future_stay):
    floor = structure[1]
    r = commandant_client.patch(f"/api/v1/floors/{floor.pk}", {"is_female": True}, format="json")
    assert r.status_code == 409 and r.json()["rule_code"] == "H4"
    floor.refresh_from_db()
    assert floor.is_female is False


def test_room_rename_renames_its_beds(commandant_client, structure):
    building, floor, room, beds = structure
    assert commandant_client.patch(f"/api/v1/rooms/{room.pk}", {"code": "T-1-109"}, format="json").status_code == 200
    assert sorted(Bed.objects.filter(room=room).values_list("code", flat=True)) == ["T-1-109-1", "T-1-109-2"]


def test_a6_bed_lookup_by_code_is_camp_scoped(commandant_client, structure, camps):
    bed = structure[3][0]
    assert [b["id"] for b in commandant_client.get(f"/api/v1/beds?code={bed.code}").data] == [bed.pk]
    foreign = Bed.objects.filter(room__floor__building__camp=camps[1]).first()
    assert commandant_client.get(f"/api/v1/beds?code={foreign.code}").data == []


def test_a6_room_lookup_by_code_is_camp_scoped(commandant_client, structure, camps):
    room = structure[2]
    got = commandant_client.get(f"/api/v1/rooms?code={room.code}").data
    got = got["results"] if isinstance(got, dict) else got
    assert [(r["id"], r["floor"]) for r in got] == [(room.pk, room.floor_id)]
    foreign = Room.objects.filter(floor__building__camp=camps[1]).first()
    other = commandant_client.get(f"/api/v1/rooms?code={foreign.code}").data
    assert (other["results"] if isinstance(other, dict) else other) == []
