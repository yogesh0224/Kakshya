from django.urls import path

from .views import (
    ClassDetailView,
    ClassListCreateView,
    MembershipListCreateView,
    ResourceListCreateView,
)


urlpatterns = [
    path("classes/", ClassListCreateView.as_view(), name="class-list-create"),
    path("classes/<uuid:class_id>/", ClassDetailView.as_view(), name="class-detail"),
    path("classes/<uuid:class_id>/memberships/", MembershipListCreateView.as_view(), name="class-memberships"),
    path("classes/<uuid:class_id>/resources/", ResourceListCreateView.as_view(), name="class-resources"),
]
