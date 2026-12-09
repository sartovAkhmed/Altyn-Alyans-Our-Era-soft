from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
router.trailing_slash = "/?"  # accept both `bookings/my` and `bookings/my/`
router.register("sport-objects", views.SportObjectViewSet, basename="sport-object")
router.register("activity-types", views.ActivityTypeViewSet, basename="activity-type")
router.register("sections", views.SectionViewSet, basename="section")
router.register("schedule-templates", views.ScheduleTemplateViewSet, basename="schedule-template")
router.register("sessions", views.SessionViewSet, basename="session")
router.register("bookings", views.BookingViewSet, basename="booking")
router.register("interests", views.InterestViewSet, basename="interest")

urlpatterns = router.urls
