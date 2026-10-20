from .notification_api import RealNotificationsView
from django.urls import path

from .views import (
    ApproveClassJoinRequestView,
    ClassDetailView,
    ClassAnnouncementListCreateView,
    ClassJoinRequestListCreateView,
    MyClassJoinRequestView,
    ClassListCreateView,
    ClassLookupView,
    DeclineClassJoinRequestView,
    MembershipDetailView,
    MembershipListCreateView,
    ResourceAssetListCreateView,
    ResourceDetailView,
    ResourceFileView,
    ResourceListCreateView,
    ResourcePreviewView,
    ResourcePptxMediaView,
)


urlpatterns = [
    path("notifications/", RealNotificationsView.as_view(), name="real-class-notifications"),
    path("classes/", ClassListCreateView.as_view(), name="class-list-create"),
    path("classes/lookup/", ClassLookupView.as_view(), name="class-lookup"),
    path("classes/<uuid:class_id>/", ClassDetailView.as_view(), name="class-detail"),
    path("classes/<uuid:class_id>/announcements/", ClassAnnouncementListCreateView.as_view(), name="class-announcements"),
    path("classes/<uuid:class_id>/join-requests/mine/", MyClassJoinRequestView.as_view(), name="my-class-join-request"),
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
    path("library/assets/", ResourceAssetListCreateView.as_view(), name="resource-assets"),
    path("classes/<uuid:class_id>/resources/", ResourceListCreateView.as_view(), name="class-resources"),
    path("resources/<uuid:resource_id>/", ResourceDetailView.as_view(), name="resource-detail"),
    path("resources/<uuid:resource_id>/file/", ResourceFileView.as_view(), name="resource-file"),
    path("resources/<uuid:resource_id>/preview/", ResourcePreviewView.as_view(), name="resource-preview"),
    path("resources/<uuid:resource_id>/pptx-media/", ResourcePptxMediaView.as_view(), name="resource-pptx-media"),
]
