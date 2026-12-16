import re
from pathlib import Path
from unittest import mock

import pytest
import requests
from django.conf import settings

from apps.assistant import services

pytestmark = pytest.mark.django_db


def _reply(text):
    r = mock.Mock()
    r.json.return_value = {"candidates": [{"content": {"parts": [{"text": "thinking", "thought": True}, {"text": text}]}}]}
    r.raise_for_status.return_value = None
    return r


@pytest.fixture
def key(settings):
    settings.GEMINI_API_KEY = "test-key"
    settings.GEMINI_MODEL = "test-model"


def test_reply_goes_back_and_the_key_stays_on_the_server(api_client_for, key):
    client = api_client_for(role="worker")
    with mock.patch("apps.assistant.services.requests.post", return_value=_reply("Откройте вкладку «Спорт».")) as post:
        r = client.post("/api/v1/assistant", {"messages": [{"role": "user", "text": "Как записаться на футбол?"}],
                                               "page": "/m/sports"}, format="json")
    assert r.status_code == 200, r.data
    assert r.data == {"reply": "Откройте вкладку «Спорт»."}  # the thought part is dropped
    (url,), kw = post.call_args
    assert "test-model:generateContent" in url and kw["headers"]["x-goog-api-key"] == "test-key"
    system = kw["json"]["systemInstruction"]["parts"][0]["text"]
    assert "/m/sports" in system and "SP3" in system
    assert kw["json"]["contents"] == [{"role": "user", "parts": [{"text": "Как записаться на футбол?"}]}]


def test_history_is_trimmed_and_roles_are_mapped(api_client_for, key):
    client = api_client_for(role="commandant")
    msgs = [{"role": "user" if i % 2 == 0 else "assistant", "text": f"m{i}"} for i in range(30)] + [{"role": "user", "text": "last"}]
    with mock.patch("apps.assistant.services.requests.post", return_value=_reply("ok")) as post:
        assert client.post("/api/v1/assistant", {"messages": msgs}, format="json").status_code == 200
    contents = post.call_args.kwargs["json"]["contents"]
    assert len(contents) == services.MAX_TURNS and contents[-1]["parts"][0]["text"] == "last"
    assert {c["role"] for c in contents} == {"user", "model"}


def test_last_message_must_be_the_users(api_client_for, key):
    r = api_client_for(role="worker").post("/api/v1/assistant", {"messages": [{"role": "assistant", "text": "hi"}]}, format="json")
    assert r.status_code == 400


def test_without_key_the_assistant_is_off(api_client_for, settings):
    settings.GEMINI_API_KEY = ""
    client = api_client_for(role="worker")
    assert client.get("/api/v1/assistant").data == {"enabled": False}
    r = client.post("/api/v1/assistant", {"messages": [{"role": "user", "text": "?"}]}, format="json")
    assert r.status_code == 503 and r.data["code"] == "assistant_off"


def test_model_failure_is_a_clear_error(api_client_for, key):
    with mock.patch("apps.assistant.services.requests.post", side_effect=requests.Timeout("slow")):
        r = api_client_for(role="worker").post("/api/v1/assistant", {"messages": [{"role": "user", "text": "?"}]}, format="json")
    assert r.status_code == 502 and r.data["code"] == "assistant_unavailable"


def test_anonymous_has_no_assistant(client):
    assert client.post("/api/v1/assistant", {}, content_type="application/json").status_code == 401


def test_knowledge_has_every_rule_code():
    rules = (Path(settings.BASE_DIR).parent / "docs" / "RULES.md").read_text(encoding="utf-8")
    codes = set(re.findall(r"^\| *((?:H|S|SP|A)\d+) *\|", rules, re.M))
    assert codes, "no rule codes found in docs/RULES.md"
    missing = sorted(c for c in codes if not re.search(rf"^- {c}:", services.knowledge(), re.M))
    assert not missing, f"update apps/assistant/knowledge_rules.md: {missing}"
