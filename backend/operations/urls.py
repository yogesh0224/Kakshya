from django.urls import path

from .views import AdminClassListView, AdminOverviewView, AdminUserDetailView, AdminUserListView


urlpatterns = [
    path("overview/", AdminOverviewView.as_view(), name="admin-overview"),
    path("users/", AdminUserListView.as_view(), name="admin-users"),
    path("users/<uuid:user_id>/", AdminUserDetailView.as_view(), name="admin-user-detail"),
    path("classes/", AdminClassListView.as_view(), name="admin-classes"),
]
