"""SP21: the object is only the field, the section sets teams x players; data migration from objects to sections."""

import importlib

import pytest
from django.apps import apps as django_apps

from apps.audit.models import AuditLog
from apps.sports import services
from apps.sports.models import Section, Session

migration = importlib.import_module("apps.sports.migrations.0004_section_teams")


@pytest.fixture
def field(world):
    world.obj.layout_template = "teams"
    world.obj.layout = {"sport": "football"}
    world.obj.capacity = 60
    world.obj.save()
    world.section.teams_count, world.section.team_size = 2, 3
    world.section.save()
    return world.obj


def test_sp21_object_form_has_no_teams(world, api_client_for):
    client = api_client_for(user=world.admin)
    body = {"layout_template": "teams", "capacity": 40,
            "layout": {"sport": "volleyball", "teams": [{"code": "T1", "size": 8}] * 5}}
    r = client.patch(f"/api/v1/sport-objects/{world.obj.pk}", body, format="json")
    assert r.status_code == 200, r.json()
    # teams sent to the object are dropped, capacity is the field's own number
    assert r.json()["layout"] == {"sport": "volleyball"} and r.json()["capacity"] == 40


def test_sp21_basketball_court_object(world, api_client_for):
    client = api_client_for(user=world.admin)
    body = {"layout_template": "teams", "capacity": 10, "layout": {"sport": "basketball"}}
    r = client.patch(f"/api/v1/sport-objects/{world.obj.pk}", body, format="json")
    assert r.status_code == 200, r.json()
    assert r.json()["layout"] == {"sport": "basketball"}
    r = client.patch(f"/api/v1/sections/{world.section.pk}", {"teams_count": 2, "team_size": 5}, format="json")
    assert r.status_code == 200, r.json()
    assert r.json()["capacity"] == 10
    world.obj.refresh_from_db()
    world.section.refresh_from_db()
    detail = services.session_slots(world.session(world.at(1, 17)))
    assert detail[:5] == ["T1-1", "T1-2", "T1-3", "T1-4", "T1-5"] and len(detail) == 10


def test_sp21_unknown_sport_is_refused(world, api_client_for):
    client = api_client_for(user=world.admin)
    body = {"layout_template": "teams", "capacity": 10, "layout": {"sport": "hockey"}}
    r = client.patch(f"/api/v1/sport-objects/{world.obj.pk}", body, format="json")
    assert r.status_code == 400 and r.json()["code"] == "invalid_layout"


def test_sp21_section_sets_teams_and_session_limit(world, field, api_client_for):
    client = api_client_for(user=world.admin)
    r = client.patch(f"/api/v1/sections/{world.section.pk}", {"teams_count": 6, "team_size": 8}, format="json")
    assert r.status_code == 200, r.json()
    assert r.json()["capacity"] == 48 and r.json()["teams_count"] == 6
    assert AuditLog.objects.filter(action="section.update", object_id=str(world.section.pk)).exists()
    world.section.refresh_from_db()
    s = world.session(world.at(1, 17))
    assert s.capacity == 48
    detail = api_client_for(user=world.worker(shift="NIGHT")).get(f"/api/v1/sessions/{s.pk}").json()
    assert [t["code"] for t in detail["layout"]["teams"]] == ["T1", "T2", "T3", "T4", "T5", "T6"]
    assert len(detail["seats"]) == 48 and "T6-8" in detail["seats"]
    assert detail["layout"]["sport"] == "football"


def test_sp21_section_on_field_requires_teams(world, field, api_client_for):
    client = api_client_for(user=world.admin)
    body = {"sport_object": field.pk, "activity_type": world.atype.pk, "name": "No teams"}
    r = client.post("/api/v1/sections", body, format="json")
    assert r.status_code == 409 and r.json()["rule_code"] == "SP21"
    r = client.post("/api/v1/sections", {**body, "teams_count": 5, "team_size": 8}, format="json")
    assert r.status_code == 201 and r.json()["capacity"] == 40


def test_sp21_teams_must_fit_the_field(world, field, api_client_for):
    client = api_client_for(user=world.admin)
    r = client.patch(f"/api/v1/sections/{world.section.pk}", {"teams_count": 8, "team_size": 8}, format="json")
    assert r.status_code == 409 and r.json()["rule_code"] == "SP21" and r.json()["params"]["capacity"] == 60
    # and the field cannot shrink below a section on it
    r = client.patch(f"/api/v1/sport-objects/{field.pk}", {"capacity": 5}, format="json")
    assert r.status_code == 409 and r.json()["rule_code"] == "SP21"


def test_sp21_cannot_remove_booked_team_place(world, field, api_client_for):
    s = world.session(world.at(1, 17))
    world.book(world.guest(), s, seat_code="T2-3")
    client = api_client_for(user=world.admin)
    r = client.patch(f"/api/v1/sections/{world.section.pk}", {"teams_count": 1}, format="json")
    assert r.status_code == 409 and r.json()["rule_code"] == "SP21" and r.json()["params"]["seats"] == ["T2-3"]
    r = client.patch(f"/api/v1/sections/{world.section.pk}", {"teams_count": 5}, format="json")
    assert r.status_code == 200
    s.refresh_from_db()
    assert s.capacity == 15  # future sessions follow the section, bookings kept


def test_sp21_booking_limited_by_section(world, field, api_client_for):
    world.section.teams_count, world.section.team_size = 1, 1
    world.section.save()
    s = world.session(world.at(1, 17))
    assert s.capacity == 1
    r = api_client_for(user=world.worker(shift="NIGHT")).post("/api/v1/bookings", {"session": s.pk, "team_name": "Solo"}, format="json")
    assert r.status_code == 201 and r.json()["seat_code"] == "T1-1"
    r = api_client_for(user=world.worker(shift="NIGHT")).post("/api/v1/bookings", {"session": s.pk}, format="json")
    assert r.status_code == 409 and r.json()["rule_code"] == "SP3"


def test_sp21_section_on_other_template_ignores_teams(world, api_client_for):
    client = api_client_for(user=world.admin)
    r = client.patch(f"/api/v1/sections/{world.section.pk}", {"teams_count": 3, "team_size": 3}, format="json")
    assert r.status_code == 200 and r.json()["teams_count"] is None and r.json()["capacity"] == world.obj.capacity


def test_sp21_migration_moves_teams_to_sections(world):
    obj = world.obj
    obj.layout_template = "teams"
    obj.layout = {"sport": "volleyball", "teams": [{"code": f"T{i}", "size": 8} for i in range(1, 6)]}
    obj.capacity = 40
    obj.save()
    other = Section.objects.create(sport_object=obj, activity_type=world.atype, name="Second")
    migration.forwards(django_apps, None)
    obj.refresh_from_db()
    assert obj.layout == {"sport": "volleyball"} and obj.capacity == 40
    for section in (world.section, other):
        section.refresh_from_db()
        assert (section.teams_count, section.team_size) == (5, 8)
        assert services.section_capacity(section) == 40
    assert len(services.layout_slots(Session(section=world.section).section.sport_object) or []) == 0
    s = world.session(world.at(1, 17))
    assert len(services.session_slots(s)) == 40


def test_sp21_migration_keeps_uneven_teams_in_sessions(world):
    obj = world.obj
    obj.layout_template = "teams"
    old = {"teams": [{"code": "A", "size": 2}, {"code": "B", "size": 3}]}
    obj.layout = old
    obj.save()
    s = world.session(world.at(1, 17), capacity=5)
    world.book(world.guest(), s, seat_code="B-3")
    migration.forwards(django_apps, None)
    s.refresh_from_db()
    world.section.refresh_from_db()
    assert s.layout == old and "B-3" in services.session_slots(s)  # booked seat code still valid
    assert (world.section.teams_count, world.section.team_size) == (2, 3)
