#!/bin/sh
set -e

python manage.py migrate --noinput
python manage.py collectstatic --noinput

# First start: load the case materials once (SEED_ON_START=true, default).
if [ "${SEED_ON_START:-true}" = "true" ]; then
  python manage.py shell -c "
from apps.camps.models import Bed
import sys
sys.exit(0 if Bed.objects.exists() else 1)
" || python manage.py seed_materials
fi

exec "$@"
