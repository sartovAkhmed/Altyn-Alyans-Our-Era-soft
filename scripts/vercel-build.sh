#!/bin/sh
# Vercel build: prepare the database (migrations, first-time seed from data/materials), then build the frontend.
# Runs on Vercel's build machine, where the connected Neon database variables are available.
set -e

# Python 3.12 with the backend dependencies in a throwaway venv (the build image's python3 may be older).
python3 -m pip install --quiet --disable-pip-version-check --user uv 2>/dev/null \
  || python3 -m pip install --quiet --disable-pip-version-check --break-system-packages uv
python3 -m uv venv --quiet --python 3.12 /tmp/venv
python3 -m uv pip install --quiet --python /tmp/venv/bin/python -r requirements.txt
PY=/tmp/venv/bin/python

# Migrations go through a direct connection, not the pooler.
if [ -n "$DATABASE_URL_UNPOOLED" ]; then export DATABASE_URL="$DATABASE_URL_UNPOOLED"; fi

cd backend
$PY manage.py migrate --noinput
# First deploy only: load the case materials and the demo bed states.
if ! $PY manage.py shell -c "
import sys
from apps.camps.models import Bed
sys.exit(0 if Bed.objects.exists() else 1)
"; then
  $PY manage.py seed_materials
  $PY manage.py demo_bed_states || echo "demo_bed_states skipped"
fi
cd ..

npm run build --prefix frontend
