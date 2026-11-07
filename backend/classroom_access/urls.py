"""Coordinator preparation routes only; no board authorization endpoints."""
from django.urls import path

from .views import (
    ClassCredentialIssueView, ClassShiftListCreateView,
    DailyTeacherPinView, TeachingPeriodCreateView,
)

urlpatterns = [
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
