from django.urls import re_path

from . import views

urlpatterns = [
    re_path(r"^service-requests/?$", views.RequestListView.as_view(), name="service-requests"),
    re_path(r"^service-requests/(?P<pk>\d+)/cancel/?$", views.RequestCancelView.as_view(), name="service-request-cancel"),
    re_path(r"^service-requests/(?P<pk>\d+)/set-status/?$", views.RequestStatusView.as_view(), name="service-request-status"),
    re_path(r"^service-requests/(?P<pk>\d+)/photo/?$", views.RequestPhotoView.as_view(), name="service-request-photo"),
]
