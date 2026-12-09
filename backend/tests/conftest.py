"""Shared pytest fixtures.

- `materials_db`: the test DB loaded once per session with data/materials (seed_materials).
  Tests using it run inside a transaction that is rolled back, so the seeded state is shared.
- `api_client_for(role)`: authenticated DRF client.
"""

import pytest
from django.core.management import call_command
from rest_framework.test import APIClient


@pytest.fixture(scope="session")
def django_db_setup(django_db_setup, django_db_blocker):
    with django_db_blocker.unblock():
        from apps.camps.models import Bed

        if not Bed.objects.exists():
            call_command("seed_materials", verbosity=0)


@pytest.fixture
def materials_db(db):
    """Seeded DB (rolled back after each test)."""
    return db


@pytest.fixture
def user_factory(db):
    from apps.accounts.models import User

    counter = {"n": 0}

    def make(role="worker", **kwargs):
        counter["n"] += 1
        kwargs.setdefault("username", f"test_{role}_{counter['n']}")
        return User.objects.create(role=role, **kwargs)

    return make


@pytest.fixture
def api_client_for(user_factory):
    def make(user=None, role=None, **kwargs):
        if user is None:
            user = user_factory(role=role or "superadmin", **kwargs)
        client = APIClient()
        client.force_authenticate(user=user)
        client.user = user
        return client

    return make
