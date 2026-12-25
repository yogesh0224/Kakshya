"""Feature-flagged coordinator preparation API.

No class-lobby login, QR activation, or PIN unlock endpoint is exposed here.
Those require a separate reviewed scoped capability and rate-limit boundary.
"""
from django.conf import settings
from django.core.exceptions import ValidationError
from django.shortcuts import get_object_or_404
from django.utils.dateparse import parse_date, parse_datetime
from rest_framework import status
from rest_framework.exceptions import NotFound
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from authenticate.presentation import teacher_label
from authenticate.models import User
from classrooms.models import Classroom
from operations.models import Institution

from .attempt_throttle import AttemptBudgetResponseMixin
from .models import ClassShift, TeachingPeriod
from .services import (
    update_shift, cancel_shift,
    create_period, create_shift, issue_class_account,
    issue_teacher_daily_pin, require_class_coordinator, require_coordinator,
    revoke_teacher_daily_pin,
)



class ClassroomAccessStatusView(APIView):
    """Read-only capability check, available even while the feature is off.

    Do not reveal credentials, PINs, memberships, schema, or file access. The
    feature gate is still enforced by every actual coordinator operation.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        response = Response({
            "coordinator_setup_enabled": bool(
                getattr(settings, "KAKSHYA_CLASSROOM_ACCESS_ENABLED", False)
            ),
        })
        response["Cache-Control"] = "private, no-store"
        response["Pragma"] = "no-cache"
        return response


class CoordinatorAccessView(AttemptBudgetResponseMixin, APIView):
    permission_classes = [IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if not getattr(settings, "KAKSHYA_CLASSROOM_ACCESS_ENABLED", False):
            raise NotFound("Institution classroom access is not enabled.")

    def org(self, request, org_id):
        org = get_object_or_404(Institution, pk=org_id, active=True)
        require_coordinator(request.user, org)
        return org

    def classroom(self, request, org_id, class_id):
        room = get_object_or_404(
            Classroom.objects.select_related("organization"),
            pk=class_id, organization_id=org_id,
        )
        require_class_coordinator(request.user, room)
        return room


def validation_response(exc):
    return Response({"detail": " ".join(exc.messages)}, status=status.HTTP_400_BAD_REQUEST)


def secret_response(value, status_code=status.HTTP_200_OK):
    response = Response(value, status=status_code)
    response["Cache-Control"] = "private, no-store"
    response["Pragma"] = "no-cache"
    return response


def serialize_period(period):
    return {
        "id": str(period.id),
        "position": period.position,
        "teacher_id": str(period.teacher_id),
        "teacher_name": teacher_label(period.teacher.display_name),
        "subject": period.subject,
        "scheduled_start_at": period.scheduled_start_at,
        "scheduled_end_at": period.scheduled_end_at,
        "effective_start_at": period.effective_start_at,
        "effective_end_at": period.effective_end_at,
        "status": period.status,
    }


class ClassCredentialIssueView(CoordinatorAccessView):
    def post(self, request, org_id, class_id):
        classroom = self.classroom(request, org_id, class_id)
        credentials = issue_class_account(coordinator=request.user, classroom=classroom)
        # Show exactly once to coordinator, never in GET/list/logging.
        return secret_response(credentials, status.HTTP_201_CREATED)


class DailyTeacherPinView(CoordinatorAccessView):
    def post(self, request, org_id, teacher_id):
        org = self.org(request, org_id)
        teacher = get_object_or_404(User, pk=teacher_id)
        try:
            on_date = parse_date(str(request.data.get("local_date", "")))
            result = issue_teacher_daily_pin(
                coordinator=request.user, institution=org,
                teacher=teacher, on_date=on_date,
            )
        except (ValidationError, ValueError, TypeError) as exc:
            if not isinstance(exc, ValidationError):
                exc = ValidationError("Provide a valid teaching date.")
            return validation_response(exc)
        return secret_response(result, status.HTTP_201_CREATED)

    def delete(self, request, org_id, teacher_id):
        org = self.org(request, org_id)
        teacher = get_object_or_404(User, pk=teacher_id)
        try:
            on_date = parse_date(str(request.data.get("local_date", "")))
            revoked = revoke_teacher_daily_pin(
                coordinator=request.user, institution=org,
                teacher=teacher, on_date=on_date,
            )
        except (ValidationError, ValueError, TypeError) as exc:
            if not isinstance(exc, ValidationError):
                exc = ValidationError("Provide a valid teaching date.")
            return validation_response(exc)
        return Response({"revoked": revoked})


class ClassShiftListCreateView(CoordinatorAccessView):
    def get(self, request, org_id, class_id):
        classroom = self.classroom(request, org_id, class_id)
        from .weekly_routines import ensure_weekly_day
        ensure_weekly_day(classroom=classroom)
        shifts = ClassShift.objects.filter(classroom=classroom).select_related(
            "weekly_routine",
        ).prefetch_related(
            "periods__teacher",
        ).order_by("opens_at")
        return Response({"shifts": [{
            "id": str(shift.pk),
            "local_date": shift.local_date,
            "timezone_name": shift.timezone_name,
            "label": shift.label,
            "opens_at": shift.opens_at,
            "closes_at": shift.closes_at,
            "status": shift.status,
            "revision": shift.revision,
            "weekly_routine_id": str(shift.weekly_routine_id) if shift.weekly_routine_id else None,
            # Current scheduled target for preparation, not historical room attribution.
            "scheduled_room_id": str(shift.weekly_routine.room_id) if shift.weekly_routine_id else None,
            "periods": [serialize_period(period) for period in shift.periods.all()],
        } for shift in shifts]})

    def post(self, request, org_id, class_id):
        classroom = self.classroom(request, org_id, class_id)
        try:
            shift = create_shift(
                coordinator=request.user,
                classroom=classroom,
                label=request.data.get("label"),
                local_date=parse_date(str(request.data.get("local_date", ""))),
                opens_at=parse_datetime(str(request.data.get("opens_at", ""))),
                closes_at=parse_datetime(str(request.data.get("closes_at", ""))),
                timezone_name=str(request.data.get("timezone_name") or "Asia/Kathmandu"),
            )
        except (ValidationError, TypeError, AttributeError, ValueError) as exc:
            if not isinstance(exc, ValidationError):
                exc = ValidationError("Provide valid shift dates and times.")
            return validation_response(exc)
        return Response({"id": str(shift.pk), "status": shift.status},
                        status=status.HTTP_201_CREATED)



class ClassShiftDetailView(CoordinatorAccessView):
    """Coordinator changes future planned teaching hours without migrating data."""

    def patch(self, request, org_id, class_id, shift_id):
        classroom = self.classroom(request, org_id, class_id)
        shift = get_object_or_404(ClassShift, pk=shift_id, classroom=classroom)
        try:
            updated = update_shift(
                coordinator=request.user, shift=shift,
                label=request.data.get("label"),
                local_date=parse_date(str(request.data.get("local_date", ""))),
                opens_at=parse_datetime(str(request.data.get("opens_at", ""))),
                closes_at=parse_datetime(str(request.data.get("closes_at", ""))),
                expected_revision=request.data.get("revision"),
            )
        except (ValidationError, TypeError, AttributeError, ValueError) as exc:
            if not isinstance(exc, ValidationError):
                exc = ValidationError("Provide valid shift dates and times.")
            return validation_response(exc)
        return Response({
            "id": str(updated.pk), "status": updated.status,
            "revision": updated.revision,
        })

    def delete(self, request, org_id, class_id, shift_id):
        classroom = self.classroom(request, org_id, class_id)
        shift = get_object_or_404(ClassShift, pk=shift_id, classroom=classroom)
        try:
            cancelled = cancel_shift(
                coordinator=request.user, shift=shift,
                expected_revision=request.data.get("revision"),
            )
        except ValidationError as exc:
            return validation_response(exc)
        return Response({
            "id": str(cancelled.pk), "status": cancelled.status,
            "revision": cancelled.revision,
            "deleted": False, "cancelled": True,
        })


class TeachingPeriodCreateView(CoordinatorAccessView):
    def post(self, request, org_id, class_id, shift_id):
        classroom = self.classroom(request, org_id, class_id)
        shift = get_object_or_404(ClassShift, pk=shift_id, classroom=classroom)
        try:
            import uuid
            teacher_id = uuid.UUID(str(request.data.get("teacher_id", "")))
        except (ValueError, TypeError, AttributeError):
            return validation_response(ValidationError("Provide a valid teacher ID."))
        teacher = get_object_or_404(User, pk=teacher_id)
        try:
            period = create_period(
                coordinator=request.user, shift=shift, teacher=teacher,
                position=request.data.get("position"),
                subject=request.data.get("subject"),
                starts_at=parse_datetime(str(request.data.get("starts_at", ""))),
                ends_at=parse_datetime(str(request.data.get("ends_at", ""))),
            )
        except (ValidationError, TypeError, AttributeError, ValueError) as exc:
            if not isinstance(exc, ValidationError):
                exc = ValidationError("Provide valid period fields and timestamps.")
            return validation_response(exc)
        return Response({"id": str(period.pk), "status": period.status},
                        status=status.HTTP_201_CREATED)
