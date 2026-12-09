from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter(trailing_slash=False)
router.register("camps", views.CampViewSet, basename="camp")
router.register("buildings", views.BuildingViewSet, basename="building")
router.register("floors", views.FloorViewSet, basename="floor")
router.register("rooms", views.RoomViewSet, basename="room")
router.register("beds", views.BedViewSet, basename="bed")
router.register("building-departments", views.BuildingDepartmentViewSet, basename="building-department")

urlpatterns = router.urls
