"""Service requests (RULES 2a): RQ1-RQ4, camp scoping, photo access, audit and notifications."""

import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from apps.audit.models import AuditLog
from apps.camps.models import Camp
from apps.housing.models import Stay, StayStatus
from apps.notifications.models import Notification
from apps.service_requests.models import ServiceRequest, Status

URL = "/api/v1/service-requests"


@pytest.fixture(autouse=True)
def _tmp_media(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path


@pytest.fixture
def worker_stay(materials_db, monkeypatch):
    """A confirmed employee stay, with "today" pinned inside it."""
    stay = (Stay.objects.filter(status=StayStatus.CONFIRMED, employee__isnull=False)
            .select_related("employee", "bed__room__floor__building").order_by("id").first())
    monkeypatch.setattr("apps.housing.services.today", lambda: stay.date_from)
    return stay


@pytest.fixture
def worker(worker_stay, user_factory):
    return user_factory(role="worker", employee=worker_stay.employee)


def _png(size=(8, 8), fmt="PNG"):
    buf = io.BytesIO()
    Image.new("RGB", size, "red").save(buf, fmt)
    return buf.getvalue()


def _post(client, **data):
    data.setdefault("category", "broken")
    data.setdefault("description", "Не работает розетка у кровати")
    return client.post(URL, data, format="multipart")


def test_rq1_request_takes_place_and_camp_from_current_stay(api_client_for, worker, worker_stay):
    resp = _post(api_client_for(user=worker))
    assert resp.status_code == 201
    body = resp.json()
    assert body["status"] == "accepted" and body["location"] == worker_stay.bed.room.code
    req = ServiceRequest.objects.get(pk=body["id"])
    assert req.bed_id == worker_stay.bed_id
    assert req.camp_id == worker_stay.bed.room.floor.building.camp_id


def test_rq1_no_bed_no_request(api_client_for, user_factory, materials_db):
    from apps.staff.models import Employee

    emp = Employee.objects.exclude(stays__isnull=False).first() or Employee.objects.last()
    Stay.objects.filter(employee=emp).delete()
    resp = _post(api_client_for(user=user_factory(role="worker", employee=emp)))
    assert resp.status_code == 409 and resp.json()["rule_code"] == "RQ1"


def test_rq1_guest_with_booking_can_submit(api_client_for, materials_db, monkeypatch):
    from apps.accounts.models import User

    guest = User.objects.filter(role="guest", guest_booking__isnull=False).first()  # the seeded demo guest
    stay = Stay.objects.filter(guest_booking=guest.guest_booking).exclude(status=StayStatus.CANCELLED).first()
    monkeypatch.setattr("apps.housing.services.today", lambda: stay.date_from)
    assert _post(api_client_for(user=guest)).status_code == 201


def test_rq2_limit_of_active_requests(api_client_for, worker):
    client = api_client_for(user=worker)
    for _ in range(5):
        assert _post(client).status_code == 201
    resp = _post(client)
    assert resp.status_code == 409 and resp.json()["rule_code"] == "RQ2"
    # A finished request frees a slot.
    ServiceRequest.objects.filter(pk=ServiceRequest.objects.filter(user=worker).first().pk).update(status=Status.DONE)
    assert _post(client).status_code == 201


def test_rq3_status_moves_forward_only(api_client_for, worker, worker_stay):
    req_id = _post(api_client_for(user=worker)).json()["id"]
    camp_id = worker_stay.bed.room.floor.building.camp_id
    cmd = api_client_for(role="commandant", camp_id=camp_id)
    ok = cmd.post(f"{URL}/{req_id}/set-status", {"status": "in_progress", "comment": "Электрик едет"}, format="json")
    assert ok.status_code == 200 and ok.json()["status"] == "in_progress"
    assert ok.json()["resolution_comment"] == "Электрик едет"
    back = cmd.post(f"{URL}/{req_id}/set-status", {"status": "accepted"}, format="json")
    assert back.status_code == 409 and back.json()["rule_code"] == "RQ3"
    done = cmd.post(f"{URL}/{req_id}/set-status", {"status": "done"}, format="json")
    assert done.status_code == 200 and done.json()["done_at"]
    again = cmd.post(f"{URL}/{req_id}/set-status", {"status": "in_progress"}, format="json")
    assert again.status_code == 409 and again.json()["rule_code"] == "RQ3"


def test_rq3_author_cancels_only_while_accepted(api_client_for, worker, worker_stay):
    client = api_client_for(user=worker)
    first = _post(client).json()["id"]
    assert client.post(f"{URL}/{first}/cancel").json()["status"] == "cancelled"
    second = _post(client).json()["id"]
    camp_id = worker_stay.bed.room.floor.building.camp_id
    api_client_for(role="commandant", camp_id=camp_id).post(f"{URL}/{second}/set-status", {"status": "in_progress"}, format="json")
    resp = client.post(f"{URL}/{second}/cancel")
    assert resp.status_code == 409 and resp.json()["rule_code"] == "RQ3"


def test_rq4_description_required_and_limited(api_client_for, worker):
    client = api_client_for(user=worker)
    assert _post(client, description="   ").json()["rule_code"] == "RQ4"
    assert _post(client, description="x" * 1001).json()["rule_code"] == "RQ4"
    assert _post(client, category="nope").status_code == 400


def test_rq4_photo_is_checked_by_content(api_client_for, worker):
    client = api_client_for(user=worker)
    good = SimpleUploadedFile("evil name.exe", _png(), content_type="application/x-msdownload")
    resp = _post(client, photo=good)
    assert resp.status_code == 201 and resp.json()["has_photo"]
    assert ServiceRequest.objects.get(pk=resp.json()["id"]).photo.name.endswith(".png")  # server-chosen name, real format
    fake = SimpleUploadedFile("a.png", b"<script>alert(1)</script>", content_type="image/png")
    bad = _post(client, photo=fake)
    assert bad.status_code == 400 and bad.json()["rule_code"] == "RQ4"
    gif = SimpleUploadedFile("a.gif", _png(fmt="GIF"), content_type="image/gif")
    assert _post(client, photo=gif).status_code == 400
    big = SimpleUploadedFile("big.png", _png() + b"0" * (5 * 1024 * 1024), content_type="image/png")
    assert _post(client, photo=big).status_code == 400


def test_photo_only_for_author_and_camp_handlers(api_client_for, user_factory, worker, worker_stay):
    req_id = _post(api_client_for(user=worker), photo=SimpleUploadedFile("p.png", _png(), content_type="image/png")).json()["id"]
    camp_id = worker_stay.bed.room.floor.building.camp_id
    own = api_client_for(user=worker).get(f"{URL}/{req_id}/photo")
    assert own.status_code == 200 and own["X-Content-Type-Options"] == "nosniff" and own["Content-Type"] == "image/png"
    assert api_client_for(role="commandant", camp_id=camp_id).get(f"{URL}/{req_id}/photo").status_code == 200
    other_camp = Camp.objects.exclude(pk=camp_id).first()
    assert api_client_for(role="commandant", camp_id=other_camp.pk).get(f"{URL}/{req_id}/photo").status_code == 404
    stranger = user_factory(role="worker", employee=None)
    assert api_client_for(user=stranger).get(f"{URL}/{req_id}/photo").status_code == 404
    assert api_client_for(role="hr").get(f"{URL}/{req_id}/photo").status_code == 404


def test_visibility_and_roles(api_client_for, user_factory, worker, worker_stay):
    req_id = _post(api_client_for(user=worker)).json()["id"]
    camp_id = worker_stay.bed.room.floor.building.camp_id
    other_camp = Camp.objects.exclude(pk=camp_id).first()
    assert [r["id"] for r in api_client_for(user=worker).get(URL).json()] == [req_id]
    assert api_client_for(user=user_factory(role="worker", employee=None)).get(URL).json() == []
    assert req_id in [r["id"] for r in api_client_for(role="commandant", camp_id=camp_id).get(URL).json()]
    assert req_id not in [r["id"] for r in api_client_for(role="commandant", camp_id=other_camp.pk).get(URL).json()]
    assert req_id in [r["id"] for r in api_client_for(role="superadmin").get(URL).json()]
    assert api_client_for(role="instructor").get(URL).json() == []
    # Handlers cannot create requests; a foreign commandant cannot change status.
    assert _post(api_client_for(role="commandant", camp_id=camp_id)).status_code == 403
    foreign = api_client_for(role="commandant", camp_id=other_camp.pk).post(f"{URL}/{req_id}/set-status", {"status": "done"}, format="json")
    assert foreign.status_code == 404
    assert api_client_for(user=worker).post(f"{URL}/{req_id}/set-status", {"status": "done"}, format="json").status_code == 403


def test_status_filter(api_client_for, worker, worker_stay):
    client = api_client_for(user=worker)
    a = _post(client).json()["id"]
    b = _post(client).json()["id"]
    client.post(f"{URL}/{b}/cancel")
    assert [r["id"] for r in client.get(URL, {"status": "accepted"}).json()] == [a]


def test_audit_and_notifications(api_client_for, user_factory, worker, worker_stay):
    camp_id = worker_stay.bed.room.floor.building.camp_id
    commandant = user_factory(role="commandant", camp_id=camp_id)
    req_id = _post(api_client_for(user=worker)).json()["id"]
    assert Notification.objects.filter(user=commandant, kind="request_new", payload__request=req_id).exists()
    api_client_for(user=commandant).post(f"{URL}/{req_id}/set-status", {"status": "done", "comment": "Починили"}, format="json")
    note = Notification.objects.get(user=worker, kind="request_status")
    assert note.payload["title_key"] == "requests:notify.status.done"
    actions = list(AuditLog.objects.filter(object_type="service_requests.servicerequest", object_id=str(req_id)).values_list("action", flat=True))
    assert "service_request.create" in actions and "service_request.set_status" in actions
