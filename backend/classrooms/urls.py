from django.urls import path

from .views import (
    ApproveClassJoinRequestView,
    ClassDetailView,
    ClassJoinRequestListCreateView,
    ClassListCreateView,
    ClassLookupView,
    DeclineClassJoinRequestView,
    MembershipDetailView,
    MembershipListCreateView,
    ResourceDetailView,
    ResourceListCreateView,
)


urlpatterns = [
    path("classes/", ClassListCreateView.as_view(), name="class-list-create"),
    path("classes/lookup/", ClassLookupView.as_view(), name="class-lookup"),
    path("classes/<uuid:class_id>/", ClassDetailView.as_view(), name="class-detail"),
    path("classes/<uuid:class_id>/memberships/", MembershipListCreateView.as_view(), name="class-memberships"),
    path(
        "classes/<uuid:class_id>/memberships/<uuid:membership_id>/",
        MembershipDetailView.as_view(),
        name="class-membership-detail",
    ),
    path(
        "classes/<uuid:class_id>/join-requests/",
        ClassJoinRequestListCreateView.as_view(),
        name="class-join-requests",
    ),
    path(
        "classes/<uuid:class_id>/join-requests/<uuid:request_id>/approve/",
        ApproveClassJoinRequestView.as_view(),
        name="class-join-request-approve",
    ),
    path(
        "classes/<uuid:class_id>/join-requests/<uuid:request_id>/decline/",
        DeclineClassJoinRequestView.as_view(),
        name="class-join-request-decline",
    ),
    path("classes/<uuid:class_id>/resources/", ResourceListCreateView.as_view(), name="class-resources"),
    path("resources/<uuid:resource_id>/", ResourceDetailView.as_view(), name="resource-detail"),
]
