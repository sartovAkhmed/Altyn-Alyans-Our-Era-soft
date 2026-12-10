"""SP19 (team names) and SP20 (per-session layout edited by the instructor)."""

import pytest

from apps.audit.models import AuditLog
from apps.sports.models import Session


def post_booking(client, session, **extra):
    return client.post("/api/v1/bookings", {"session": session.pk, **extra}, format="json")


@pytest.fixture
def teams(world):
    world.obj.layout_template = "teams"
    world.obj.layout = {"sport": "football", "teams": [{"code": "A", "size": 2}, {"code": "B", "size": 2}]}
    world.obj.save()
    return world.session(world.at(1, 17))


def layout_put(client, session, **body):
    return client.put(f"/api/v1/sessions/{session.pk}/layout", body, format="json")


# ---------------------------------------------------------------- SP19


def test_sp19_first_player_in_empty_team_must_name_it(world, teams, api_client_for):
    a = api_client_for(user=world.worker(shift="NIGHT"))
    r = post_booking(a, teams, seat_code="A-1")
    assert r.status_code == 409 and r.json()["rule_code"] == "SP19"
    assert not teams.bookings.exists()
    r = post_booking(a, teams, seat_code="A-1", team_name="  Red   Wolves ")
    assert r.status_code == 201
    teams.refresh_from_db()
    assert teams.team_names == {"A": "Red Wolves"}
    assert AuditLog.objects.filter(action="session.team_name", object_id=str(teams.pk)).exists()
    detail = a.get(f"/api/v1/sessions/{teams.pk}").json()
    assert detail["team_names"] == {"A": "Red Wolves"}


def test_sp19_second_player_keeps_the_name(world, teams, api_client_for):
    a, b = (api_client_for(user=world.worker(shift="NIGHT")) for _ in range(2))
    post_booking(a, teams, seat_code="A-1", team_name="Wolves")
    r = post_booking(b, teams, seat_code="A", team_name="Other")  # team not empty: name is ignored, not required
    assert r.status_code == 201 and r.json()["seat_code"] == "A-2"
    teams.refresh_from_db()
    assert teams.team_names == {"A": "Wolves"}
    assert post_booking(api_client_for(user=world.worker(shift="NIGHT")), teams, seat_code="B-1").json()["rule_code"] == "SP19"


def test_sp19_team_name_length_limited(world, teams, api_client_for):
    a = api_client_for(user=world.worker(shift="NIGHT"))
    r = post_booking(a, teams, seat_code="A-1", team_name="x" * 31)
    assert r.status_code == 409 and r.json()["rule_code"] == "SP19"


def test_sp19_name_cleared_when_team_empties(world, teams, api_client_for):
    a, b = (api_client_for(user=world.worker(shift="NIGHT")) for _ in range(2))
    b1 = post_booking(a, teams, seat_code="A-1", team_name="Wolves").json()
    b2 = post_booking(b, teams, seat_code="A-2").json()
    assert a.delete(f"/api/v1/bookings/{b1['id']}").status_code == 200
    teams.refresh_from_db()
    assert teams.team_names == {"A": "Wolves"}  # still one player
    assert b.delete(f"/api/v1/bookings/{b2['id']}").status_code == 200
    teams.refresh_from_db()
    assert teams.team_names == {}
    assert AuditLog.objects.filter(action="session.team_name_clear", object_id=str(teams.pk)).exists()


def test_sp19_instructor_renames_team_with_players(world, teams, api_client_for):
    a = api_client_for(user=world.worker(shift="NIGHT"))
    post_booking(a, teams, seat_code="A-1", team_name="Wolves")
    coach = api_client_for(user=world.instructor)
    r = coach.post(f"/api/v1/sessions/{teams.pk}/team-name", {"team": "A", "name": "Lions"}, format="json")
    assert r.status_code == 200 and r.json()["team_names"] == {"A": "Lions"}
    r = coach.post(f"/api/v1/sessions/{teams.pk}/team-name", {"team": "B", "name": "Tigers"}, format="json")
    assert r.status_code == 409 and r.json()["rule_code"] == "SP19"  # empty team has no name
    assert a.post(f"/api/v1/sessions/{teams.pk}/team-name", {"team": "A", "name": "X"}, format="json").status_code == 403
    assert AuditLog.objects.filter(action="session.team_rename", actor=world.instructor).exists()


# ---------------------------------------------------------------- SP20


def test_sp20_instructor_adds_team_and_capacity_follows(world, teams, api_client_for):
    coach = api_client_for(user=world.instructor)
    layout = {"sport": "football", "teams": [{"code": "A", "size": 3}, {"code": "B", "size": 3}, {"code": "C", "size": 3}]}
    r = layout_put(coach, teams, layout=layout, dry_run=True)
    assert r.status_code == 200 and r.json()["check"]["capacity"] == 9 and r.json()["saved"] is False
    teams.refresh_from_db()
    assert teams.layout is None and teams.capacity == 4
    r = layout_put(coach, teams, layout=layout)
    assert r.status_code == 200
    teams.refresh_from_db()
    assert teams.capacity == 9 and teams.layout == layout
    assert len(r.json()["session"]["seats"]) == 9 and r.json()["session"]["layout_overridden"] is True
    assert AuditLog.objects.filter(action="session.layout", object_id=str(teams.pk), actor=world.instructor).exists()
    # the object keeps its own layout
    world.obj.refresh_from_db()
    assert len(world.obj.layout["teams"]) == 2
    # a new booking may use the new team
    w = api_client_for(user=world.worker(shift="NIGHT"))
    assert post_booking(w, teams, seat_code="C-3", team_name="Cats").json()["seat_code"] == "C-3"


def test_sp20_cannot_remove_booked_place(world, teams, api_client_for):
    w = api_client_for(user=world.worker(shift="NIGHT"))
    post_booking(w, teams, seat_code="B-2", team_name="Bears")
    coach = api_client_for(user=world.instructor)
    r = layout_put(coach, teams, layout={"teams": [{"code": "A", "size": 2}, {"code": "B", "size": 1}]}, dry_run=True)
    assert r.status_code == 409 and r.json()["rule_code"] == "SP20" and r.json()["params"]["seats"] == ["B-2"]
    r = layout_put(coach, teams, layout={"teams": [{"code": "A", "size": 2}]})
    assert r.status_code == 409 and r.json()["rule_code"] == "SP20"
    teams.refresh_from_db()
    assert teams.layout is None and teams.capacity == 4


def test_sp20_removing_empty_team_drops_its_name(world, teams, api_client_for):
    teams.team_names = {"A": "Ghost"}  # stale name of an empty team
    teams.save()
    coach = api_client_for(user=world.instructor)
    assert layout_put(coach, teams, layout={"teams": [{"code": "B", "size": 2}]}).status_code == 200
    teams.refresh_from_db()
    assert teams.team_names == {} and teams.capacity == 2


def test_sp20_cards_capacity_not_below_bookings(world, api_client_for):
    s = world.session(world.at(1, 17))  # cards, capacity 3
    for _ in range(2):
        assert post_booking(api_client_for(user=world.worker(shift="NIGHT")), s).status_code == 201
    coach = api_client_for(user=world.instructor)
    r = layout_put(coach, s, capacity=1)
    assert r.status_code == 409 and r.json()["rule_code"] == "SP20"
    r = layout_put(coach, s, capacity=12)
    assert r.status_code == 200
    s.refresh_from_db()
    assert s.capacity == 12 and s.layout is None


def test_sp20_only_staff_of_the_section(world, teams, api_client_for, user_factory):
    other_coach = api_client_for(user=user_factory(role="instructor"))
    assert layout_put(other_coach, teams, layout={"teams": [{"code": "A", "size": 5}]}).status_code == 404
    worker = api_client_for(user=world.worker(shift="NIGHT"))
    assert layout_put(worker, teams, layout={"teams": [{"code": "A", "size": 5}]}).status_code == 403
    admin = api_client_for(user=world.admin)
    assert layout_put(admin, teams, layout={"teams": [{"code": "A", "size": 5}]}).status_code == 200


def test_sp20_section_teams_change_keeps_session_override(world, teams, api_client_for):
    coach = api_client_for(user=world.instructor)
    layout_put(coach, teams, layout={"teams": [{"code": "A", "size": 5}]})
    other = world.session(world.at(2, 17))
    admin = api_client_for(user=world.admin)
    world.obj.capacity = 20
    world.obj.save()
    # SP21: teams are set by the section now
    r = admin.patch(f"/api/v1/sections/{world.section.pk}", {"teams_count": 2, "team_size": 7}, format="json")
    assert r.status_code == 200
    assert Session.objects.get(pk=teams.pk).capacity == 5
    assert Session.objects.get(pk=other.pk).capacity == 14
