"""Notifications API: own list, unread filter, read, read-all; notify() contract."""

from django.core import mail

from apps.notifications.models import Notification
from apps.notifications.services import notify, notify_role


def test_notify_creates_and_emails(user_factory):
    user = user_factory(role="worker", email="w@example.com")
    created = notify(user, "generic", {"text": "Hello"})
    assert len(created) == 1 and created[0].emailed_at is not None
    assert len(mail.outbox) == 1 and "Hello" in mail.outbox[0].body


def test_notify_role_filters_by_camp(user_factory):
    from apps.camps.models import Camp

    a = Camp.objects.create(name="N camp A", code="nca")
    b = Camp.objects.create(name="N camp B", code="ncb")
    in_a = user_factory(role="commandant", camp=a)
    in_b = user_factory(role="commandant", camp=b)
    notify_role("commandant", "generic", {}, camp_id=a.pk, email=False)
    assert Notification.objects.filter(user=in_a).exists()
    assert not Notification.objects.filter(user=in_b).exists()


def test_list_read_and_read_all(api_client_for, user_factory):
    me = user_factory(role="worker")
    other = user_factory(role="worker")
    n1, n2 = notify(me, "generic", {"text": "1"}, email=False)[0], notify(me, "generic", {"text": "2"}, email=False)[0]
    foreign = notify(other, "generic", {}, email=False)[0]
    client = api_client_for(user=me)
    data = client.get("/api/v1/notifications").json()
    assert {x["id"] for x in data} == {n1.pk, n2.pk}
    assert set(data[0]) == {"id", "kind", "payload", "created_at", "read_at"}
    assert client.post(f"/api/v1/notifications/{n1.pk}/read").status_code == 200
    assert [x["id"] for x in client.get("/api/v1/notifications", {"unread": 1}).json()] == [n2.pk]
    assert client.post(f"/api/v1/notifications/{foreign.pk}/read").status_code == 404
    assert client.post("/api/v1/notifications/read-all").json() == {"updated": 1}
    assert client.get("/api/v1/notifications", {"unread": 1}).json() == []
    foreign.refresh_from_db()
    assert foreign.read_at is None
