"""Coordinator shared-PIN control and restricted room-board handoff endpoints."""
import hashlib

from django.core.exceptions import PermissionDenied, ValidationError
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated

from authenticate.presentation import teacher_label
from operations.models import Institution, InstitutionMembership
from classrooms.models import Classroom, ClassMembership
from authenticate.access import has_teaching_entitlement
from .models import TeacherDailyPin
from .services import issue_teacher_daily_pin, recover_teacher_daily_pin
from rest_framework import status

from .lobby_services import class_lobby_from_cookie
from .lobby_views import (
    CLASS_COOKIE, ClassOnlyAPIView, _count_attempt, no_store_response,
)
from .models import ClassShift
from .room_services import room_from_cookie
from .room_views import ROOM_COOKIE
from .services import require_coordinator
from .teaching_services import (
    claim_shift_teacher, end_shift_teacher, issue_shared_pin,
    pin_status, revoke_shared_pin,
)
from .views import CoordinatorAccessView, validation_response


class CoordinatorTeacherPinReadinessView(CoordinatorAccessView):
    """Read-only readiness for actively assigned institution teachers.

    Only staff can see issued/not-issued status. No code, verifier, private
    resource, or personal-teacher session is returned.
    """

    def get(self, request, org_id, class_id):
        from .teaching_services import nepal_day
        from .services import eligible_teacher
        org = self.org(request, org_id)
        classroom = get_object_or_404(
            Classroom, pk=class_id, organization=org,
            operational_status=Classroom.OperationalStatus.ACTIVE,
        )
        members = ClassMembership.objects.filter(
            classroom=classroom, role=ClassMembership.Role.TEACHER,
            status=ClassMembership.Status.ACTIVE,
        ).select_related("user")
        teachers, unavailable = [], []
        for member in members:
            person = member.user
            if eligible_teacher(person, classroom):
                teachers.append(person)
                continue
            # Only the authenticated coordinator may see assignment-specific
            # access diagnostics. Never send names, account or entitlement
            # state to the public board roster.
            if not person.is_active:
                reason = "Account is inactive."
            elif not has_teaching_entitlement(person):
                reason = "Teaching access is not enabled for this account."
            elif not InstitutionMembership.objects.filter(
                institution=org, user=person, active=True,
                role__in=(
                    InstitutionMembership.Role.TEACHER,
                    InstitutionMembership.Role.OWNER,
                    InstitutionMembership.Role.COORDINATOR,
                    InstitutionMembership.Role.MANAGER,
                ),
            ).exists():
                reason = "Institution teaching membership is missing or inactive."
            else:
                reason = "Teaching authorization needs review."
            unavailable.append({
                "teacher_id": str(person.pk),
                "name": teacher_label(person.display_name),
                "reason": reason,
            })
        today = nepal_day()
        issued = set(TeacherDailyPin.objects.filter(
            institution=org, local_date=today, revoked_at__isnull=True,
            teacher_id__in=[person.pk for person in teachers],
        ).values_list("teacher_id", flat=True))
        return no_store_response({
            "local_date": today.isoformat(),
            "assigned_count": len(teachers) + len(unavailable),
            "ineligible": unavailable,
            "teachers": [{
                "teacher_id": str(person.pk),
                "issued": person.pk in issued,
            } for person in teachers],
        })


class PersonalDailyTeacherPinView(CoordinatorAccessView):
    """Own teacher PIN only: status, issue, explicit reveal and rotation.

    A reveal uses an authenticated personal session; it never grants a
    personal login to the classroom board or exposes someone else's code.
    """

    def _assigned(self, request, org_id):
        org = get_object_or_404(Institution, pk=org_id, active=True)
        from .section_shifts import cover_classes
        from .teaching_services import nepal_day
        if not has_teaching_entitlement(request.user):
            raise PermissionDenied("Active teaching access is required.")
        if not InstitutionMembership.objects.filter(
            institution=org, user=request.user, active=True,
            role__in=("teacher", "owner", "coordinator"),
        ).exists() or not Classroom.objects.filter(
            organization=org, operational_status=Classroom.OperationalStatus.ACTIVE,
            memberships__user=request.user,
            memberships__role=ClassMembership.Role.TEACHER,
            memberships__status=ClassMembership.Status.ACTIVE,
        ).exists() and not cover_classes(request.user, nepal_day(), org).filter(organization=org).exists():
            raise PermissionDenied("You are not assigned to teach at this institution.")
        return org

    def get(self, request, org_id):
        org = self._assigned(request, org_id)
        from .teaching_services import nepal_day
        today = nepal_day()
        record = TeacherDailyPin.objects.filter(
            institution=org, teacher=request.user, local_date=today,
            revoked_at__isnull=True,
        ).first()
        return no_store_response({
            "local_date": today.isoformat(), "issued": record is not None,
            "issued_at": record.issued_at if record else None,
        })

    def post(self, request, org_id):
        org = self._assigned(request, org_id)
        from .teaching_services import nepal_day
        from .lobby_views import _count_attempt
        # At most 5 requested rotations in 15 minutes per authenticated
        # user/institution; never allow a caller-supplied teacher identifier.
        _count_attempt(f"teacher-pin-self:{org.pk}:{request.user.pk}", 5, seconds=900)
        today = nepal_day()
        already = TeacherDailyPin.objects.filter(
            institution=org, teacher=request.user, local_date=today,
            revoked_at__isnull=True,
        ).exists()
        if already and request.data.get("rotate") is not True:
            return no_store_response({
                "detail": "Your PIN is already issued. Choose View today's PIN or Replace PIN.",
            }, status.HTTP_409_CONFLICT)
        if already and request.data.get("rotate") is True:
            from .models import ShiftTeachingState
            # Rotating during a shared-board turn would revoke its file and
            # Class Memory access, potentially stranding unsaved annotations.
            if ShiftTeachingState.objects.filter(
                shift__classroom__organization=org,
                shift__local_date=today,
                shift__status=ClassShift.Status.ACTIVE,
                current_teacher=request.user,
            ).exists():
                return no_store_response({
                    "detail": "Finish and save the current classroom lesson before replacing your PIN.",
                }, status.HTTP_409_CONFLICT)
        try:
            issued = issue_teacher_daily_pin(
                coordinator=request.user, institution=org, teacher=request.user,
                on_date=today, self_service=True,
            )
        except ValidationError as exc:
            return validation_response(exc)
        return no_store_response(issued, status.HTTP_201_CREATED)


class PersonalDailyTeacherPinRevealView(PersonalDailyTeacherPinView):
    """Explicitly view your *existing* four-digit PIN, without rotating it."""

    def post(self, request, org_id):
        org = self._assigned(request, org_id)
        from .teaching_services import nepal_day
        # Limited even for signed-in teachers: 10,000 candidate HMAC checks
        # have bounded server cost, and repeated secret disclosure is risky.
        _count_attempt(
            f"teacher-pin-reveal:{org.pk}:{request.user.pk}", 4, seconds=900,
        )
        try:
            result = recover_teacher_daily_pin(
                institution=org, teacher=request.user, on_date=nepal_day(),
            )
        except ValidationError as exc:
            return validation_response(exc)
        return no_store_response(result)


class InstitutionDailyClassPinView(CoordinatorAccessView):
    """One shared code per institution-local day; never disclose it on GET."""

    def get(self, request, org_id):
        org = self.org(request, org_id)
        return no_store_response(pin_status(institution=org))

    def post(self, request, org_id):
        org = self.org(request, org_id)
        try:
            result = issue_shared_pin(coordinator=request.user, institution=org)
        except ValidationError as exc:
            return validation_response(exc)
        return no_store_response(result, status.HTTP_201_CREATED)

    def delete(self, request, org_id):
        org = self.org(request, org_id)
        revoked = revoke_shared_pin(coordinator=request.user, institution=org)
        return no_store_response({"revoked": revoked})


def _board_session(request):
    """Prefer paired room credentials; do not mix board identities."""
    room_token = request.COOKIES.get(ROOM_COOKIE, "")
    if room_token:
        return {"room_session": room_from_cookie(token=room_token)}
    return {
        "lobby_session": class_lobby_from_cookie(
            token=request.COOKIES.get(CLASS_COOKIE, ""),
        ),
    }


class BoardTeacherStartView(ClassOnlyAPIView):
    def post(self, request, shift_id):
        session = _board_session(request)
        # Shared 4-digit PIN: rate-limit per caller IP and board in addition to
        # persistent failed-attempt locking on ShiftTeachingState.
        ip = str(request.META.get("REMOTE_ADDR") or "unknown")[:80]
        _count_attempt(
            "board-pin-attempt-ip:" + hashlib.sha256(ip.encode()).hexdigest(),
            40, seconds=900,
        )
        board = session.get("room_session") or session.get("lobby_session")
        _count_attempt(
            "board-pin-attempt-session:" + str(board.pk),
            20, seconds=900,
        )
        shift = get_object_or_404(ClassShift, pk=shift_id)
        if shift.status == ClassShift.Status.PLANNED:
            # A four-digit PIN cannot be brute-forced to open the next
            # scheduled class. These shared-cache limits also work BEFORE a
            # ShiftTeachingState exists to count failed PIN attempts.
            _count_attempt(
                f"board-room-day-first-pin:{board.pk}:{shift.pk}:15m",
                5, seconds=900,
            )
            _count_attempt(
                f"board-room-day-first-pin:{board.pk}:{shift.pk}:day",
                12, seconds=86400,
            )
        try:
            result = claim_shift_teacher(
                shift=shift, teacher_id=request.data.get("teacher_id"),
                pin=request.data.get("pin"), **session,
            )
        except ValidationError as exc:
            return validation_response(exc)
        if not result["ok"]:
            return no_store_response({
                "detail": "Daily PIN is incorrect or temporarily locked.",
            }, status.HTTP_429_TOO_MANY_REQUESTS if result["locked"] else
               status.HTTP_403_FORBIDDEN)
        return no_store_response({
            "started": True, "shift_opened_by_pin": result["shift_opened_by_pin"],
            "teacher_id": result["teacher_id"],
            "teacher_name": result["teacher_name"],
            "personal_identity_verified": False,
            # Only this teacher's class-attached, intentionally shared files
            # are readable on this restricted board; never their personal Library.
            "class_materials_unlocked": True,
            "private_resources_unlocked": False,
        })


class BoardTeacherEndView(ClassOnlyAPIView):
    def post(self, request, shift_id):
        session = _board_session(request)
        # The room board now owns a real Django TeachingSession. It cannot
        # discard the board state by calling the retired handoff endpoint.
        # Use /teaching/memory/finish/ for atomic checkpoint + ClassMemory.
        return no_store_response({
            "detail": "Save and hand over through the Class Memory finish action.",
        }, status.HTTP_409_CONFLICT)
