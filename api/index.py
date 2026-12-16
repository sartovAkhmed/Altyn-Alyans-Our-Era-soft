"""Vercel entry point: the Django backend as one Python serverless function.

vercel.json sends /api/* and /admin/* here; everything else is the built frontend (frontend/dist).
"""
import os
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

from django.core.wsgi import get_wsgi_application  # noqa: E402

app = get_wsgi_application()
