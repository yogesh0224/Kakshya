"""Coordinator preparation routes only; no board authorization endpoints."""
from django.urls import path

from .lobby_views import (
    ClassCsrfView, ClassLoginView, ClassLobbyView, ClassLogoutView,
    ShiftChallengeCreateView, TeacherActivationPreviewView,
    TeacherActivationApproveView,
)
from .views import (
    ClassroomAccessStatusView, ClassCredentialIssueView, ClassShiftListCreateView,
    DailyTeacherPinView, TeachingPeriodCreateView,
)

urlpatterns = [
    path("classroom-access/status/", ClassroomAccessStatusView.as_view(), name="classroom-access-status"),
    path("classroom-access/csrf/", ClassCsrfView.as_view(), name="classroom-access-csrf"),
    path("classroom-access/login/", ClassLoginView.as_view(), name="classroom-access-login"),
    path("classroom-access/lobby/", ClassLobbyView.as_view(), name="classroom-access-lobby"),
    path("classroom-access/logout/", ClassLogoutView.as_view(), name="classroom-access-logout"),
    path(
        "classroom-access/shifts/<uuid:shift_id>/activation-challenge/",
        ShiftChallengeCreateView.as_view(), name="classroom-shift-challenge",
    ),
    path(
        "classroom-access/activation/preview/",
        TeacherActivationPreviewView.as_view(), name="classroom-activation-preview",
    ),
    path(
        "classroom-access/activation/approve/",
        TeacherActivationApproveView.as_view(), name="classroom-activation-approve",
    ),
    path(
        "institutions/<uuid:org_id>/classes/<uuid:class_id>/access-credential/",
        ClassCredentialIssueView.as_view(), name="class-access-credential-issue",
    ),
    path(
        "institutions/<uuid:org_id>/classroom-pins/<uuid:teacher_id>/",
        DailyTeacherPinView.as_view(), name="classroom-daily-pin",
    ),
    path(
        "institutions/<uuid:org_id>/classes/<uuid:class_id>/class-shifts/",
        ClassShiftListCreateView.as_view(), name="classroom-class-shifts",
    ),
    path(
        "institutions/<uuid:org_id>/classes/<uuid:class_id>/class-shifts/<uuid:shift_id>/periods/",
        TeachingPeriodCreateView.as_view(), name="classroom-teaching-period-create",
    ),
]
