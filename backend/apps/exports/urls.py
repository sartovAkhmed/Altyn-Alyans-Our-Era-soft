from django.urls import path
from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter(trailing_slash=False)
router.register("export-templates", views.ExportTemplateViewSet, basename="export-template")

urlpatterns = [
    path("exports/reports", views.ReportsView.as_view()),
    path("exports", views.ExportView.as_view()),
    *router.urls,
]
