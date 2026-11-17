"""Coordinator-only recurring timetable management.

The paired smartboard does not use these endpoints and cannot edit a routine.
"""
from django.core.exceptions import ValidationError
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response

from .models import WeeklyRoutine
from .views import CoordinatorAccessView, validation_response
from .weekly_routines import (
    create_weekly_routine, list_weekly_routines, skip_weekly_date,
    restore_weekly_date,
    update_weekly_routine, save_weekly_day_override, remove_weekly_day_override,
)


class WeeklyRoutineListCreateView(CoordinatorAccessView):
    def get(self, request, org_id):
        institution = self.org(request, org_id)
        return Response({"routines": list_weekly_routines(institution)})

    def post(self, request, org_id):
        institution = self.org(request, org_id)
        try:
            entry = create_weekly_routine(
                coordinator=request.user, institution=institution, values=request.data,
            )
        except (ValidationError, ValueError, TypeError) as exc:
            if not isinstance(exc, ValidationError):
                exc = ValidationError("Invalid weekly timetable fields.")
            return validation_response(exc)
        return Response(entry, status=status.HTTP_201_CREATED)


class WeeklyRoutineDetailView(CoordinatorAccessView):
    def patch(self, request, org_id, routine_id):
        institution = self.org(request, org_id)
        rule = get_object_or_404(
            WeeklyRoutine, pk=routine_id, classroom__organization=institution,
        )
        try:
            entry = update_weekly_routine(
                coordinator=request.user, institution=institution, rule=rule,
                values=request.data, expected_revision=request.data.get("revision"),
            )
        except (ValidationError, ValueError, TypeError) as exc:
            if not isinstance(exc, ValidationError):
                exc = ValidationError("Invalid weekly timetable fields.")
            return validation_response(exc)
        return Response(entry)


class WeeklyRoutineSkipView(CoordinatorAccessView):
    def post(self, request, org_id, routine_id):
        institution = self.org(request, org_id)
        rule = get_object_or_404(
            WeeklyRoutine, pk=routine_id, classroom__organization=institution,
        )
        try:
            outcome = skip_weekly_date(
                coordinator=request.user, institution=institution,
                rule=rule, on_date=request.data.get("local_date"),
                reason=request.data.get("reason") or "No class",
            )
        except (ValidationError, ValueError, TypeError) as exc:
            if not isinstance(exc, ValidationError):
                exc = ValidationError("Choose an upcoming scheduled date.")
            return validation_response(exc)
        return Response(outcome, status=status.HTTP_201_CREATED)

    def delete(self, request, org_id, routine_id):
        institution = self.org(request, org_id)
        rule = get_object_or_404(
            WeeklyRoutine, pk=routine_id, classroom__organization=institution,
        )
        try:
            outcome = restore_weekly_date(
                coordinator=request.user, institution=institution,
                rule=rule, on_date=request.data.get("local_date"),
            )
        except (ValidationError, ValueError, TypeError) as exc:
            if not isinstance(exc, ValidationError):
                exc = ValidationError("Choose a valid skipped date.")
            return validation_response(exc)
        return Response(outcome)


class WeeklyRoutineDateOverrideView(CoordinatorAccessView):
    """Coordinator-only one-date replacement; routine remains unchanged."""

    def post(self, request, org_id, routine_id):
        institution = self.org(request, org_id)
        rule = get_object_or_404(
            WeeklyRoutine, pk=routine_id, classroom__organization=institution,
        )
        try:
            result = save_weekly_day_override(
                coordinator=request.user, institution=institution,
                rule=rule, values=request.data,
            )
        except (ValidationError, ValueError, TypeError) as exc:
            if not isinstance(exc, ValidationError):
                exc = ValidationError("Invalid one-day timetable.")
            return validation_response(exc)
        return Response(result, status=status.HTTP_200_OK)

    def delete(self, request, org_id, routine_id):
        institution = self.org(request, org_id)
        rule = get_object_or_404(
            WeeklyRoutine, pk=routine_id, classroom__organization=institution,
        )
        try:
            result = remove_weekly_day_override(
                coordinator=request.user, institution=institution, rule=rule,
                on_date=request.data.get("local_date"),
                expected_revision=request.data.get("revision"),
            )
        except (ValidationError, ValueError, TypeError) as exc:
            if not isinstance(exc, ValidationError):
                exc = ValidationError("Invalid one-day timetable.")
            return validation_response(exc)
        return Response(result)
