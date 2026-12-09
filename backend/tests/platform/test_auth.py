from datetime import timedelta
from unittest import mock

import pytest
from django.conf import settings
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import UnknownLoginAttempt, User
from apps.accounts.services import issue_guest_code
from apps.housing.models import GuestBooking
from apps.notifications.models import Notification
from apps.staff.models import Employee

pytestmark = pytest.mark.django_db
GOOGLE = "apps.accounts.services.verify_google_token"


def _google(client, email, name="Test"):
    with mock.patch(GOOGLE, return_value={"email": email, "name": name}):
        return client.post("/api/v1/auth/google", {"credential": "x"}, format="json")


def test_auth_config_is_public():
    r = APIClient().get("/api/v1/auth/config")
    assert r.status_code == 200 and set(r.data) == {"demo_login", "google_client_id"}


def test_a1_google_login_for_directory_email_creates_worker(employee):
    r = _google(APIClient(), "T9001@Example.com")
    assert r.status_code == 200
    assert {"access", "refresh", "user"} <= set(r.data)
    assert r.data["user"]["role"] == "worker" and r.data["user"]["employee"] == employee.pk
    assert User.objects.filter(employee=employee).count() == 1
    me = APIClient()
    me.credentials(HTTP_AUTHORIZATION="Bearer " + r.data["access"])
    assert me.get("/api/v1/auth/me").data["email"] == "t9001@example.com"


def test_a2_unknown_email_is_denied_logged_and_admin_notified(user_factory, db):
    admin = user_factory(role="superadmin")
    r = _google(APIClient(), "stranger@example.com", "Stranger")
    assert r.status_code == 403 and r.data["rule_code"] == "A2"
    assert UnknownLoginAttempt.objects.filter(email="stranger@example.com", resolved=False).count() == 1
    assert Notification.objects.filter(user=admin, kind="unknown_email").exists()
    _google(APIClient(), "stranger@example.com")  # repeated attempt does not create duplicates
    assert UnknownLoginAttempt.objects.filter(email="stranger@example.com").count() == 1


def test_a2_admin_resolves_unknown_login_by_linking_email(admin_client, employee):
    _google(APIClient(), "new.mail@example.com")
    attempt = UnknownLoginAttempt.objects.get(email="new.mail@example.com")
    assert len(admin_client.get("/api/v1/auth/unknown-logins").data) >= 1
    r = admin_client.post(f"/api/v1/auth/unknown-logins/{attempt.pk}/resolve", {"employee": employee.pk}, format="json")
    assert r.status_code == 200 and r.data["resolved"] is True
    employee.refresh_from_db()
    assert employee.email == "new.mail@example.com"
    assert _google(APIClient(), "new.mail@example.com").status_code == 200


def test_a3_guest_login_only_within_booking_dates(db):
    today = timezone.localdate()
    ok = GuestBooking.objects.create(external_id="TG-1", full_name="Гость", sex="M", date_from=today, date_to=today + timedelta(days=2))
    late = GuestBooking.objects.create(external_id="TG-2", full_name="Гость 2", sex="F", date_from=today + timedelta(days=3),
                                       date_to=today + timedelta(days=5))
    code_ok, code_late = issue_guest_code(ok), issue_guest_code(late)
    assert len(code_ok) == 6 and ok.access_code_hash and code_ok not in ok.access_code_hash
    c = APIClient()
    r = c.post("/api/v1/auth/guest", {"booking_id": "TG-1", "code": code_ok}, format="json")
    assert r.status_code == 200 and r.data["user"]["role"] == "guest" and r.data["user"]["guest_booking"] == ok.pk
    wrong = "000000" if code_ok != "000000" else "111111"
    assert c.post("/api/v1/auth/guest", {"booking_id": "TG-1", "code": wrong}, format="json").status_code == 403
    r = c.post("/api/v1/auth/guest", {"booking_id": "TG-2", "code": code_late}, format="json")
    assert r.status_code == 403 and r.data["rule_code"] == "A3"


def test_a3_reissued_code_invalidates_the_old_one(db):
    today = timezone.localdate()
    b = GuestBooking.objects.create(external_id="TG-3", full_name="Гость", sex="M", date_from=today, date_to=today + timedelta(days=1))
    old = issue_guest_code(b)
    new = issue_guest_code(b)
    c = APIClient()
    if old != new:
        assert c.post("/api/v1/auth/guest", {"booking_id": "TG-3", "code": old}, format="json").status_code == 403
    assert c.post("/api/v1/auth/guest", {"booking_id": "TG-3", "code": new}, format="json").status_code == 200


def test_a4_session_lasts_seven_days_and_refresh_works(employee):
    assert settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"] == timedelta(days=7)
    r = _google(APIClient(), "t9001@example.com")
    c = APIClient()
    refreshed = c.post("/api/v1/auth/refresh", {"refresh": r.data["refresh"]}, format="json")
    assert refreshed.status_code == 200 and "access" in refreshed.data
    assert c.post("/api/v1/auth/logout", {"refresh": r.data["refresh"]}, format="json").status_code == 204


def test_a5_deactivated_employee_cannot_login_and_token_stops_working(admin_client, employee):
    tokens = _google(APIClient(), "t9001@example.com").data
    r = admin_client.post(f"/api/v1/employees/{employee.pk}/deactivate", {"reason": "dismissed"}, format="json")
    assert r.status_code == 200 and r.data["is_active"] is False
    again = _google(APIClient(), "t9001@example.com")
    assert again.status_code == 403 and again.data["rule_code"] == "A5"
    c = APIClient()
    c.credentials(HTTP_AUTHORIZATION="Bearer " + tokens["access"])
    assert c.get("/api/v1/auth/me").status_code == 401
    assert c.post("/api/v1/auth/refresh", {"refresh": tokens["refresh"]}, format="json").status_code == 401


def test_a5_inactive_employee_without_user_is_denied(employee):
    Employee.objects.filter(pk=employee.pk).update(is_active=False)
    assert _google(APIClient(), "t9001@example.com").data["rule_code"] == "A5"


@override_settings(DEMO_LOGIN=True)
def test_a8_demo_login_enabled(materials_db):
    c = APIClient()
    users = c.get("/api/v1/auth/demo-users")
    assert users.status_code == 200 and {"username", "role", "full_name", "camp_name"} <= set(users.data[0])
    r = c.post("/api/v1/auth/demo", {"role": "superadmin"}, format="json")
    assert r.status_code == 200 and r.data["user"]["role"] == "superadmin" and r.data["user"]["is_demo"]
    r = c.post("/api/v1/auth/demo", {"username": users.data[0]["username"]}, format="json")
    assert r.status_code == 200


@override_settings(DEMO_LOGIN=False)
def test_a8_demo_login_forbidden_when_disabled(materials_db):
    c = APIClient()
    assert c.get("/api/v1/auth/config").data["demo_login"] is False
    r = c.post("/api/v1/auth/demo", {"role": "superadmin"}, format="json")
    assert r.status_code == 403 and r.data["rule_code"] == "A8"
    assert c.get("/api/v1/auth/demo-users").status_code == 403
