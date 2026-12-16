from django.contrib import admin
from django.urls import include, path

# Each app exposes `urls.py` with a DRF router; all mounted under /api/v1/.
api_patterns = [
    path("", include("apps.accounts.urls")),
    path("", include("apps.camps.urls")),
    path("", include("apps.staff.urls")),
    path("", include("apps.housing.urls")),
    path("", include("apps.imports.urls")),
    path("", include("apps.sports.urls")),
    path("", include("apps.notifications.urls")),
    path("", include("apps.service_requests.urls")),
    path("", include("apps.audit.urls")),
    path("", include("apps.exports.urls")),
    path("", include("apps.dashboard.urls")),
    path("", include("apps.assistant.urls")),
]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include(api_patterns)),
]
