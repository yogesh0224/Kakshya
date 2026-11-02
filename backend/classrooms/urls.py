from .notification_api import RealNotificationsView
from .institution_views import (
    InstitutionListCreateView, InstitutionOverviewView,
    InstitutionMemberCreateView, InstitutionMemberDetailView,
    InstitutionClassListCreateView, InstitutionClassAssignmentView, InstitutionClassUnassignmentView,
    InstitutionLessonDetailView,
    InstitutionMemoryReplayView, InstitutionMemoryResourcePreviewView,
    InstitutionMemoryResourceFileView, InstitutionMemoryRenderedPdfView, InstitutionMemoryPptxMediaView, InstitutionInviteExistingView, InstitutionInvitationAnswerView,
)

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
    ResourceRenderedPdfView,
    ResourcePptxMediaView,
)


urlpatterns = [
    path("institutions/", InstitutionListCreateView.as_view(), name="institution-list-create"),
    path("institutions/invitations/<uuid:invitation_id>/<str:action>/", InstitutionInvitationAnswerView.as_view(), name="institution-invitation-answer"),
    path("institutions/<uuid:org_id>/invite/", InstitutionInviteExistingView.as_view(), name="institution-invite-existing"),
    path("institutions/<uuid:org_id>/", InstitutionOverviewView.as_view(), name="institution-overview"),
    path("institutions/<uuid:org_id>/members/", InstitutionMemberCreateView.as_view(), name="institution-members"),
    path("institutions/<uuid:org_id>/members/<uuid:member_id>/", InstitutionMemberDetailView.as_view(), name="institution-member-detail"),
    path("institutions/<uuid:org_id>/classes/", InstitutionClassListCreateView.as_view(), name="institution-classes"),
    path("institutions/<uuid:org_id>/classes/<uuid:class_id>/assignments/", InstitutionClassAssignmentView.as_view(), name="institution-class-assignments"),
    path("institutions/<uuid:org_id>/classes/<uuid:class_id>/assignments/<uuid:member_id>/", InstitutionClassUnassignmentView.as_view(), name="institution-class-unassignment"),
    path("institutions/<uuid:org_id>/memories/<uuid:memory_id>/", InstitutionLessonDetailView.as_view(), name="institution-memory-detail"),
    path("institutions/<uuid:org_id>/memories/<uuid:memory_id>/replay/", InstitutionMemoryReplayView.as_view(), name="institution-memory-replay"),
    path("institutions/<uuid:org_id>/memories/<uuid:memory_id>/resources/<uuid:resource_id>/preview/", InstitutionMemoryResourcePreviewView.as_view(), name="institution-memory-resource-preview"),
    path("institutions/<uuid:org_id>/memories/<uuid:memory_id>/resources/<uuid:resource_id>/file/", InstitutionMemoryResourceFileView.as_view(), name="institution-memory-resource-file"),
    path("institutions/<uuid:org_id>/memories/<uuid:memory_id>/resources/<uuid:resource_id>/rendered/", InstitutionMemoryRenderedPdfView.as_view(), name="institution-memory-resource-rendered"),
    path("institutions/<uuid:org_id>/memories/<uuid:memory_id>/resources/<uuid:resource_id>/pptx-media/", InstitutionMemoryPptxMediaView.as_view(), name="institution-memory-pptx-media"),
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
    path("resources/<uuid:resource_id>/rendered/", ResourceRenderedPdfView.as_view(), name="resource-rendered-pdf"),
    path("resources/<uuid:resource_id>/pptx-media/", ResourcePptxMediaView.as_view(), name="resource-pptx-media"),
]
