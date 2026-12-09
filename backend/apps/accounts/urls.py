from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from . import views

urlpatterns = [
    path("auth/config", views.AuthConfigView.as_view()),
    path("auth/demo", views.DemoLoginView.as_view()),
    path("auth/demo-users", views.DemoUsersView.as_view()),
    path("auth/google", views.GoogleLoginView.as_view()),
    path("auth/guest", views.GuestLoginView.as_view()),
    path("auth/me", views.MeView.as_view()),
    path("auth/refresh", TokenRefreshView.as_view()),
    path("auth/logout", views.LogoutView.as_view()),
    path("auth/unknown-logins", views.UnknownLoginsView.as_view()),
    path("auth/unknown-logins/<int:pk>/resolve", views.UnknownLoginResolveView.as_view()),
    path("users", views.UsersView.as_view()),
]
