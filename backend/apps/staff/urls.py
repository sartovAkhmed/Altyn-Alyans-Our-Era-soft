from django.urls import path

from . import views

urlpatterns = [
    path("employees", views.EmployeeListView.as_view()),
    path("employees/<int:pk>", views.EmployeeDetailView.as_view()),
    path("employees/<int:pk>/deactivate", views.EmployeeDeactivateView.as_view()),
    path("employees/<int:pk>/link-email", views.EmployeeLinkEmailView.as_view()),
    path("departments", views.DepartmentListView.as_view()),
]
