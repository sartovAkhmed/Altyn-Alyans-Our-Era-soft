"""Journal rows name their objects as people do and point to the floor map (SPEC §11, A6)."""

import pytest

from apps.audit.services import log_action

pytestmark = pytest.mark.django_db


def _row(client, action, object_id):
    rows = client.get(f"/api/v1/audit?action={action}&page_size=500").data["results"]
    return next(r for r in rows if r["object_id"] == str(object_id))


def test_a6_journal_names_bed_by_code_and_links_to_its_floor(commandant_client, structure):
    _, floor, room, beds = structure
    assert commandant_client.post(f"/api/v1/beds/{beds[0].pk}/set-status", {"status": "broken"}, format="json").status_code == 200
    row = _row(commandant_client, "bed.set_status", beds[0].pk)
    assert row["object_label"] == "T-1-101-1"
    assert row["object_ref"] == {"floor": floor.pk, "room": room.pk, "bed": beds[0].pk}


def test_a6_journal_names_stay_by_person_and_bed(admin_client, future_stay, camps):
    log_action(None, "stay.assign", future_stay, camp=camps[0])
    row = _row(admin_client, "stay.assign", future_stay.pk)
    assert row["object_label"] == "Тестов Тест · T-1-101-1"
    assert row["object_ref"]["person"] == f"employee:{future_stay.employee_id}"
    assert row["object_ref"]["bed"] == future_stay.bed_id


def test_a6_deleted_object_keeps_its_name_from_the_snapshot(admin_client, camps):
    log_action(None, "room.delete", object_type="camps.room", object_id=999999, before={"code": "X-404"}, camp=camps[0])
    row = _row(admin_client, "room.delete", 999999)
    assert (row["object_label"], row["object_ref"]) == ("X-404", None)


def test_a6_dashboard_recent_audit_has_labels(admin_client, structure, camps):
    log_action(None, "bed.update", structure[3][1], camp=camps[0])
    recent = admin_client.get("/api/v1/dashboard").data["recent_audit"]
    assert any(r["object_label"] == "T-1-101-2" for r in recent)
