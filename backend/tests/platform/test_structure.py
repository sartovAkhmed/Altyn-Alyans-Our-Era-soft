from datetime import timedelta
from unittest import mock

import pytest
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.camps.models import Bed, Building, Floor

pytestmark = pytest.mark.django_db


def test_room_creation_creates_beds_by_capacity(commandant_client, structure, commandant):
    floor = structure[1]
    r = commandant_client.post("/api/v1/rooms", {"floor": floor.pk, "code": "T-1-102", "capacity": 3}, format="json")
    assert r.status_code == 201, r.data
    codes = list(Bed.objects.filter(room_id=r.data["id"]).order_by("number").values_list("code", flat=True))
    assert codes == ["T-1-102-1", "T-1-102-2", "T-1-102-3"]
    assert AuditLog.objects.filter(action="room.create", object_id=str(r.data["id"]), actor=commandant).exists()


def test_room_capacity_change_adds_and_removes_free_beds(commandant_client, structure):
    room = structure[2]
    assert commandant_client.patch(f"/api/v1/rooms/{room.pk}", {"capacity": 4}, format="json").status_code == 200
    assert room.beds.count() == 4
    assert commandant_client.patch(f"/api/v1/rooms/{room.pk}", {"capacity": 2}, format="json").status_code == 200
    assert room.beds.count() == 2


def test_duplicate_code_is_a_400(commandant_client, structure):
    r = commandant_client.post("/api/v1/rooms", {"floor": structure[1].pk, "code": structure[2].code, "capacity": 1}, format="json")
    assert r.status_code == 400


def test_delete_protection_when_someone_lives_in_future(commandant_client, structure, future_stay):
    building, floor, room, beds = structure
    for url in (f"/api/v1/beds/{beds[0].pk}", f"/api/v1/rooms/{room.pk}", f"/api/v1/floors/{floor.pk}",
                f"/api/v1/buildings/{building.pk}"):
        r = commandant_client.delete(url)
        assert r.status_code == 409 and r.data["code"] == "in_use", url
    assert Building.objects.filter(pk=building.pk).exists()


def test_delete_protection_when_someone_lives_now(commandant_client, structure, future_stay):
    future_stay.date_from = timezone.localdate() - timedelta(days=1)
    future_stay.save()
    assert commandant_client.delete(f"/api/v1/rooms/{structure[2].pk}").status_code == 409


def test_delete_with_only_cancelled_stays(commandant_client, structure, future_stay):
    future_stay.status = "cancelled"
    future_stay.save()
    assert commandant_client.delete(f"/api/v1/beds/{structure[3][1].pk}").status_code == 204
    # the cancelled stay still references bed 0 (history), so the database protects it
    assert commandant_client.delete(f"/api/v1/beds/{structure[3][0].pk}").status_code == 409


def test_empty_tree_can_be_deleted(commandant_client, structure):
    building, floor, room, beds = structure
    for bed in beds:
        assert commandant_client.delete(f"/api/v1/beds/{bed.pk}").status_code == 204
    assert commandant_client.delete(f"/api/v1/rooms/{room.pk}").status_code == 204
    assert commandant_client.delete(f"/api/v1/floors/{floor.pk}").status_code == 204
    assert commandant_client.delete(f"/api/v1/buildings/{building.pk}").status_code == 204
    assert AuditLog.objects.filter(action="building.delete", object_id=str(building.pk)).exists()
    assert not Building.objects.filter(pk=building.pk).exists() and not Floor.objects.filter(pk=floor.pk).exists()


def test_room_position_is_saved_and_logged(commandant_client, structure):
    room = structure[2]
    r = commandant_client.patch(f"/api/v1/rooms/{room.pk}/position", {"plan_x": 3, "plan_y": 1, "plan_side": "top"}, format="json")
    assert r.status_code == 200 and (r.data["plan_x"], r.data["plan_side"]) == (3, "top")
    room.refresh_from_db()
    assert room.plan_y == 1
    assert AuditLog.objects.filter(action="room.position", object_id=str(room.pk)).exists()


def test_set_status_repair_calls_housing_handler(commandant_client, structure):
    room = structure[2]
    fake = mock.Mock()
    with mock.patch.dict("sys.modules", {"apps.housing.services": mock.Mock(handle_room_repair=fake)}):
        r = commandant_client.post(f"/api/v1/rooms/{room.pk}/set-status", {"status": "repair", "reason": "leak"}, format="json")
    assert r.status_code == 200 and r.data["status"] == "repair"
    fake.assert_called_once()
    assert fake.call_args[0][0].pk == room.pk
    log = AuditLog.objects.get(action="room.set_status", object_id=str(room.pk))
    assert log.reason == "leak" and log.after == {"status": "repair"}
    assert commandant_client.post(f"/api/v1/rooms/{room.pk}/set-status", {"status": "bogus"}, format="json").status_code == 400


def test_building_departments_crud(commandant_client, structure):
    building = structure[0]
    r = commandant_client.post("/api/v1/building-departments", {"building": building.pk, "category": "ITR", "sex": "F"}, format="json")
    assert r.status_code == 201
    assert len(commandant_client.get(f"/api/v1/building-departments?building={building.pk}").data) == 1
    assert commandant_client.delete(f"/api/v1/building-departments/{r.data['id']}").status_code == 204


def test_structure_filters(commandant_client, structure):
    r = commandant_client.get(f"/api/v1/rooms?floor={structure[1].pk}")
    assert [x["code"] for x in r.data] == ["T-1-101"] and r.data[0]["beds_count"] == 2
    assert len(commandant_client.get(f"/api/v1/beds?room={structure[2].pk}").data) == 2
    assert len(commandant_client.get(f"/api/v1/floors?building={structure[0].pk}").data) == 1


def test_room_with_free_beds_is_deleted_with_them(commandant_client, structure):
    building, floor, room, beds = structure
    assert commandant_client.delete(f"/api/v1/rooms/{room.pk}").status_code == 204
    assert not Bed.objects.filter(pk__in=[b.pk for b in beds]).exists()


def test_building_with_empty_floors_is_deleted_as_a_tree(commandant_client, structure):
    building, floor, room, beds = structure
    assert commandant_client.delete(f"/api/v1/buildings/{building.pk}").status_code == 204
    assert not Floor.objects.filter(pk=floor.pk).exists()


def test_tree_with_history_stays_is_protected(commandant_client, structure, future_stay):
    future_stay.status = "cancelled"
    future_stay.save()
    building, floor, room, beds = structure
    assert commandant_client.delete(f"/api/v1/floors/{floor.pk}").status_code == 409
    assert Bed.objects.filter(room=room).count() == len(beds)
