from django.urls import re_path

from . import views

urlpatterns = [
    re_path(r"^imports/?$", views.ImportListView.as_view(), name="imports"),
    re_path(r"^imports/(?P<pk>\d+)/?$", views.ImportDetailView.as_view(), name="import-detail"),
    re_path(r"^imports/(?P<pk>\d+)/rows/(?P<row_id>\d+)/?$", views.ImportRowView.as_view(), name="import-row"),
    re_path(r"^imports/(?P<pk>\d+)/apply/?$", views.ImportApplyView.as_view(), name="import-apply"),
]
