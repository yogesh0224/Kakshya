from .payments import BillingView
from django.urls import path
from .tutor_views import AdminTutorDetailView

from .account_views import AdminManagedAccountCreateView, AdminManagedPasswordResetView
from .billing_views import (
    AdminInstitutionDetailView,
    AdminInstitutionListCreateView,
    AdminInstitutionTeacherDetailView,
    AdminInstitutionTeacherView,
    AdminSubscriptionDetailView,
    AdminSubscriptionListCreateView,
)
from .institution_onboarding_views import (
    AdminInstitutionAccessRequestListView,
    AdminInstitutionAccessDecisionView,
    AdminInstitutionOwnerProvisionView,
)
from .moderation_views import AdminClassModerationView
from .emergency_board_recovery import EmergencyBoardLessonsForUserView, EmergencyBoardLessonFinishView
from .views import (
    AdminAuditListView,
    AdminClassListView,
    AdminOverviewView,
    AdminSupportCaseDetailView,
    AdminSupportCaseListView,
    AdminTeachingRequestDetailView,
    AdminTeachingRequestListView,
    AdminUserDetailView,
    AdminUserListView,
)


urlpatterns = [
    path("overview/", AdminOverviewView.as_view(), name="admin-overview"),
    path("users/", AdminUserListView.as_view(), name="admin-users"),
    path("accounts/", AdminManagedAccountCreateView.as_view(), name="admin-managed-account-create"),
    path("accounts/<uuid:user_id>/password/", AdminManagedPasswordResetView.as_view(), name="admin-managed-password-reset"),
    path("users/<uuid:user_id>/", AdminUserDetailView.as_view(), name="admin-user-detail"),
    path("users/<uuid:user_id>/emergency-board-lessons/", EmergencyBoardLessonsForUserView.as_view(), name="admin-emergency-board-lessons"),
    path("emergency-board-lessons/<uuid:session_id>/recover/", EmergencyBoardLessonFinishView.as_view(), name="admin-emergency-board-recover"),
    path("teaching-requests/", AdminTeachingRequestListView.as_view(), name="admin-teaching-requests"),
    path("teaching-requests/<uuid:request_id>/", AdminTeachingRequestDetailView.as_view(), name="admin-teaching-request-detail"),
    path("support-cases/", AdminSupportCaseListView.as_view(), name="admin-support-cases"),
    path("support-cases/<uuid:case_id>/", AdminSupportCaseDetailView.as_view(), name="admin-support-case-detail"),
    path("audit/", AdminAuditListView.as_view(), name="admin-audit"),
    path("institution-requests/", AdminInstitutionAccessRequestListView.as_view(), name="admin-institution-requests"),
    path("institution-requests/<uuid:request_id>/<str:action>/", AdminInstitutionAccessDecisionView.as_view(), name="admin-institution-request-decision"),
    path("institutions/", AdminInstitutionListCreateView.as_view(), name="admin-institutions"),
    path("institutions/<uuid:institution_id>/", AdminInstitutionDetailView.as_view(), name="admin-institution-detail"),
    path("institutions/<uuid:institution_id>/owner/", AdminInstitutionOwnerProvisionView.as_view(), name="admin-institution-owner-provision"),
    path("institutions/<uuid:institution_id>/teachers/", AdminInstitutionTeacherView.as_view(), name="admin-institution-teachers"),
    path("institutions/<uuid:institution_id>/teachers/<uuid:membership_id>/", AdminInstitutionTeacherDetailView.as_view(), name="admin-institution-teacher-detail"),
    path("billing/", BillingView.as_view(), name="admin-billing"),
    path("subscriptions/", AdminSubscriptionListCreateView.as_view(), name="admin-subscriptions"),
    path("subscriptions/<uuid:subscription_id>/", AdminSubscriptionDetailView.as_view(), name="admin-subscription-detail"),
    path("tutors/<uuid:tutor_id>/", AdminTutorDetailView.as_view(), name="admin-tutor-detail"),
    path("classes/", AdminClassListView.as_view(), name="admin-classes"),
    path("classes/<uuid:class_id>/moderation/", AdminClassModerationView.as_view(), name="admin-class-moderation"),
]
