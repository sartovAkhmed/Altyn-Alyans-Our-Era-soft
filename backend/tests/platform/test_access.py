import pytest
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.camps.models import Building

pytestmark = pytest.mark.django_db


def test_a6_commandant_sees_only_own_camp(commandant_client, commandant, camps):
    r = commandant_client.get("/api/v1/buildings")
    assert r.status_code == 200 and r.data
    assert {b["camp"] for b in r.data} == {commandant.camp_id}
    assert [c["id"] for c in commandant_client.get("/api/v1/camps").data] == [commandant.camp_id]
    other = Building.objects.filter(camp=camps[1]).first()
    assert commandant_client.get(f"/api/v1/buildings/{other.pk}").status_code == 404
    emp = commandant_client.get("/api/v1/employees?page_size=500")
    assert {e["camp_id"] for e in emp.data["results"]} == {commandant.camp_id}


def test_a6_commandant_cannot_change_foreign_camp(commandant_client, camps):
    other = Building.objects.filter(camp=camps[1]).first()
    assert commandant_client.patch(f"/api/v1/buildings/{other.pk}", {"name": "x"}, format="json").status_code == 404
    r = commandant_client.post("/api/v1/buildings", {"camp": camps[1].pk, "code": "ZZ"}, format="json")
    assert r.status_code == 404
    assert commandant_client.post("/api/v1/camps", {"name": "n", "code": "n"}, format="json").status_code == 403
    assert commandant_client.delete(f"/api/v1/camps/{camps[0].pk}").status_code == 403


def test_a6_superadmin_sees_all_camps(admin_client, camps):
    assert len(admin_client.get("/api/v1/camps").data) >= 2
    assert {b["camp"] for b in admin_client.get("/api/v1/buildings").data} >= {camps[0].pk, camps[1].pk}


def test_a6_commandant_audit_is_limited_to_own_camp(commandant_client, admin_client, camps, commandant):
    admin_client.post("/api/v1/buildings", {"camp": camps[0].pk, "code": "A6-A"}, format="json")
    admin_client.post("/api/v1/buildings", {"camp": camps[1].pk, "code": "A6-B"}, format="json")
    r = commandant_client.get("/api/v1/audit?page_size=500")
    assert r.status_code == 200
    assert r.data["results"] and {e["camp"] for e in r.data["results"]} == {commandant.camp_id}
    full = admin_client.get("/api/v1/audit?object_type=camps.building&page_size=500").data["results"]
    assert {e["camp"] for e in full} >= {camps[0].pk, camps[1].pk}


def test_a7_instructor_has_no_access_to_admin_endpoints(api_client_for):
    c = api_client_for(role="instructor")
    for url in ("/api/v1/employees", "/api/v1/buildings", "/api/v1/audit", "/api/v1/dashboard", "/api/v1/exports/reports",
                "/api/v1/search?q=ab"):
        assert c.get(url).status_code == 403, url


def test_a9_permissions_are_enforced_on_the_server(api_client_for, camps, structure):
    anonymous = APIClient()
    for url in ("/api/v1/employees", "/api/v1/audit", "/api/v1/dashboard", "/api/v1/camps", "/api/v1/auth/me"):
        assert anonymous.get(url).status_code in (401, 403), url
    worker = api_client_for(role="worker", camp=camps[0])
    for url in ("/api/v1/employees", "/api/v1/audit", "/api/v1/dashboard", "/api/v1/auth/unknown-logins"):
        assert worker.get(url).status_code == 403, url
    assert worker.delete(f"/api/v1/rooms/{structure[2].pk}").status_code == 403
    hr = api_client_for(role="hr")
    assert hr.get("/api/v1/employees").status_code == 200
    assert hr.post("/api/v1/buildings", {"camp": camps[0].pk, "code": "HR"}, format="json").status_code == 403
    assert hr.get("/api/v1/audit").status_code == 403


def test_audit_model_is_read_only():
    entry = AuditLog.objects.create(action="x", object_type="y")
    with pytest.raises(RuntimeError):
        entry.save()
    with pytest.raises(RuntimeError):
        entry.delete()


def test_audit_api_is_read_only_and_filters(admin_client, camps):
    admin_client.post("/api/v1/buildings", {"camp": camps[0].pk, "code": "AUD"}, format="json")
    r = admin_client.get("/api/v1/audit?object_type=camps.building&action=building.create")
    assert r.status_code == 200 and r.data["count"] >= 1
    entry = r.data["results"][0]
    assert {"actor_name", "action", "object_type", "object_id", "before", "after", "reason", "at"} <= set(entry)
    assert admin_client.post("/api/v1/audit", {}, format="json").status_code == 405
