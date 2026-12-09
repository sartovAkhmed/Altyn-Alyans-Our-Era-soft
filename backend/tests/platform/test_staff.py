from unittest import mock

import pytest

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.staff.models import Department, Employee

pytestmark = pytest.mark.django_db


def _payload(camp, **extra):
    base = {"tab_number": "N1", "full_name": "Новиков Иван", "sex": "M", "camp": camp.pk, "shift": "DAY", "category": "WORKER"}
    base.update(extra)
    return base


def test_employee_list_filters_search_and_pagination(admin_client, camps):
    r = admin_client.get("/api/v1/employees?page_size=10")
    assert r.status_code == 200 and r.data["count"] > 10 and len(r.data["results"]) == 10
    item = r.data["results"][0]
    assert {"type", "id", "tab_number", "full_name", "sex", "department", "category", "shift", "camp_id", "email", "is_active",
            "partner", "bed_code", "manual_overrides"} <= set(item)
    one = admin_client.get(f"/api/v1/employees?search={item['tab_number']}").data["results"]
    assert item["tab_number"] in [e["tab_number"] for e in one]
    night = admin_client.get("/api/v1/employees?shift=NIGHT&page_size=500").data["results"]
    assert night and {e["shift"] for e in night} == {"NIGHT"}
    in_camp = admin_client.get(f"/api/v1/employees?camp={camps[1].pk}&sex=F&page_size=500").data["results"]
    assert {(e["camp_id"], e["sex"]) for e in in_camp} <= {(camps[1].pk, "F")}
    assert admin_client.get("/api/v1/employees?is_active=false").data["count"] == 0


def test_create_employee_and_unique_errors(admin_client, camps):
    r = admin_client.post("/api/v1/employees", _payload(camps[0], email="n1@example.com"), format="json")
    assert r.status_code == 201 and r.data["warnings"] == []
    dup_tab = admin_client.post("/api/v1/employees", _payload(camps[0]), format="json")
    assert dup_tab.status_code == 400 and dup_tab.data["code"] == "duplicate_tab_number"
    dup_mail = admin_client.post("/api/v1/employees", _payload(camps[0], tab_number="N2", email="N1@example.com"), format="json")
    assert dup_mail.status_code == 400 and dup_mail.data["code"] == "duplicate_email"
    assert AuditLog.objects.filter(action="employee.create", object_id=str(r.data["id"])).exists()


def test_same_full_name_with_other_tab_number_is_only_a_warning(admin_client, camps):
    admin_client.post("/api/v1/employees", _payload(camps[0]), format="json")
    r = admin_client.post("/api/v1/employees", _payload(camps[0], tab_number="N2"), format="json")
    assert r.status_code == 201
    assert [w["code"] for w in r.data["warnings"]] == ["same_name"]


def test_manual_edit_is_recorded_in_manual_overrides(admin_client, camps):
    emp = admin_client.post("/api/v1/employees", _payload(camps[0]), format="json").data
    dep = Department.objects.first()
    r = admin_client.patch(f"/api/v1/employees/{emp['id']}", {"shift": "NIGHT", "department": dep.pk}, format="json")
    assert r.status_code == 200 and r.data["shift"] == "NIGHT"
    ov = r.data["manual_overrides"]
    assert ov["shift"]["value"] == "NIGHT" and ov["shift"]["by"] and ov["shift"]["at"]
    assert ov["department"]["value"] == dep.pk and "full_name" not in ov
    log = AuditLog.objects.filter(action="employee.update", object_id=str(emp["id"])).latest("id")
    assert log.before["shift"] == "DAY" and log.after["shift"] == "NIGHT"


def test_deactivate_releases_bed_and_cancels_sport(admin_client, employee):
    housing = mock.Mock()
    sports = mock.Mock()
    mods = {"apps.housing.services": mock.Mock(release_employee=housing),
            "apps.sports.services": mock.Mock(cancel_all_future_bookings=sports)}
    user = User.objects.create(username="u_emp", role="worker", employee=employee)
    with mock.patch.dict("sys.modules", mods):
        r = admin_client.post(f"/api/v1/employees/{employee.pk}/deactivate", {"reason": "dismissed"}, format="json")
    assert r.status_code == 200 and r.data["is_active"] is False
    housing.assert_called_once()
    assert housing.call_args[0][3] == "dismissed"
    sports.assert_called_once()
    assert sports.call_args[0][0].pk == user.pk
    user.refresh_from_db()
    assert user.is_active is False
    employee.refresh_from_db()
    assert employee.is_active is False  # deactivated, never deleted
    assert AuditLog.objects.filter(action="employee.deactivate", reason="dismissed").exists()


def test_deactivate_works_without_other_services(admin_client, employee):
    with mock.patch.dict("sys.modules", {"apps.housing.services": None, "apps.sports.services": None}):
        assert admin_client.post(f"/api/v1/employees/{employee.pk}/deactivate", {}, format="json").status_code == 200


def test_link_email(admin_client, employee):
    r = admin_client.post(f"/api/v1/employees/{employee.pk}/link-email", {"email": "Linked@Example.com"}, format="json")
    assert r.status_code == 200 and r.data["email"] == "linked@example.com"
    assert Employee.objects.filter(email="linked@example.com").exists()
    other = Employee.objects.exclude(pk=employee.pk).first()
    dup = admin_client.post(f"/api/v1/employees/{other.pk}/link-email", {"email": "linked@example.com"}, format="json")
    assert dup.status_code == 400 and dup.data["code"] == "duplicate_email"


def test_a6_commandant_cannot_touch_foreign_employee(commandant_client, camps):
    foreign = Employee.objects.filter(camp=camps[1]).first()
    assert commandant_client.get(f"/api/v1/employees/{foreign.pk}").status_code == 404
    assert commandant_client.post(f"/api/v1/employees/{foreign.pk}/deactivate", {}, format="json").status_code == 404
    assert commandant_client.post("/api/v1/employees", _payload(camps[1]), format="json").status_code == 404


def test_departments_list(admin_client):
    r = admin_client.get("/api/v1/departments")
    assert r.status_code == 200 and r.data and {"id", "name"} == set(r.data[0])
