from django.urls import path

from .account_views import AdminManagedAccountCreateView, AdminManagedPasswordResetView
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
    path("teaching-requests/", AdminTeachingRequestListView.as_view(), name="admin-teaching-requests"),
    path("teaching-requests/<uuid:request_id>/", AdminTeachingRequestDetailView.as_view(), name="admin-teaching-request-detail"),
    path("support-cases/", AdminSupportCaseListView.as_view(), name="admin-support-cases"),
    path("support-cases/<uuid:case_id>/", AdminSupportCaseDetailView.as_view(), name="admin-support-case-detail"),
    path("audit/", AdminAuditListView.as_view(), name="admin-audit"),
    path("classes/", AdminClassListView.as_view(), name="admin-classes"),
]
