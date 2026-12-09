from django.urls import re_path
from rest_framework.routers import DefaultRouter

from . import views


class OptionalSlashRouter(DefaultRouter):
    """Trailing slash optional (other apps use no trailing slash)."""

    include_root_view = False

    def __init__(self):
        super().__init__()
        self.trailing_slash = "/?"


router = OptionalSlashRouter()
router.register("stays", views.StayViewSet, basename="stay")
router.register("pending-decisions", views.PendingDecisionViewSet, basename="pending-decision")
router.register("rules", views.RuleViewSet, basename="rule")
router.register("guest-bookings", views.GuestBookingViewSet, basename="guest-booking")

urlpatterns = [
    re_path(r"^floors/(?P<floor_id>\d+)/map/?$", views.FloorMapView.as_view(), name="floor-map"),
    re_path(r"^beds/(?P<bed_id>\d+)/card/?$", views.BedCardView.as_view(), name="bed-card"),
    re_path(r"^beds/(?P<bed_id>\d+)/candidates-for/?$", views.CandidatesView.as_view(), name="bed-candidates"),
    re_path(r"^candidates/?$", views.CandidatesView.as_view(), name="candidates"),
    re_path(r"^timeline/?$", views.TimelineView.as_view(), name="timeline"),
    re_path(r"^my/bed/?$", views.MyBedView.as_view(), name="my-bed"),
    re_path(r"^my/floor/?$", views.MyFloorView.as_view(), name="my-floor"),
] + router.urls
