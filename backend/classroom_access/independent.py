"""Independent board access. No account credentials on the shared device."""
import secrets
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.contrib.auth import SESSION_KEY, logout
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView

from authenticate.access import has_teaching_entitlement
from classrooms.access import active_teacher_membership, classroom_accepts_changes
from classrooms.models import Classroom
from teaching.models import TeachingSession
from teaching.services import start_teaching_session, end_teaching_session
from .attempt_throttle import count_attempt
from .board_memory import (
    BoardRevisionConflict, BoardSessionConflict, _checkpoint_identity, _valid_finish_attempt,
    save_locked_lesson, serialize_board_lesson, validate_checkpoint,
)
from .lobby_views import RestrictedBoardAPIView, no_store_response
from .models import IndependentBoardPass

COOKIE = "kakshya_independent_board"
ROOT = "/api/classroom-access/independent/"
NEPAL = ZoneInfo("Asia/Kathmandu")


def digest(kind, value):
    return salted_hmac("independent-board-" + kind, value, algorithm="sha256").hexdigest()


def credential_binding(teacher):
    return digest("credential-v2", f"{teacher.pk}:{teacher.board_credential_epoch}:{teacher.password}")


def eligible(room, teacher):
    return (not room.organization_id and teacher.is_active and has_teaching_entitlement(teacher)
            and classroom_accepts_changes(room) and active_teacher_membership(teacher, room))


def close_pass(grant):
    if grant.session_id and grant.session.status == TeachingSession.Status.ACTIVE:
        end_teaching_session(session=grant.session, user=grant.teacher, title=grant.classroom.name)
    grant.delete()


@transaction.atomic
def finish_expired_boards(room):
    # Reap abandoned lessons before either kind of teaching start.
    Classroom.objects.select_for_update().get(pk=room.pk)
    for grant in IndependentBoardPass.objects.select_for_update().filter(
            classroom=room, expires_at__lte=timezone.now()):
        close_pass(grant)


class TeacherBoardPassView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, class_id):
        grant = IndependentBoardPass.objects.filter(classroom_id=class_id, teacher=request.user).first()
        return no_store_response({
            "id": str(grant.pk), "connected": bool(grant.session_id),
            "expired": grant.expires_at <= timezone.now(),
        } if grant else {})

    @transaction.atomic
    def post(self, request, class_id):
        room = get_object_or_404(Classroom.objects.select_for_update(), pk=class_id)
        request.user.refresh_from_db(fields=["is_active", "password", "board_credential_epoch"])
        if not eligible(room, request.user):
            raise PermissionDenied
        now = timezone.now()
        finish_expired_boards(room)
        if TeachingSession.objects.filter(classroom=room, status="active").exists():
            return no_store_response({"detail": "Finish the current lesson before issuing another PIN."}, 409)
        IndependentBoardPass.objects.filter(classroom=room, teacher=request.user).delete()
        midnight = datetime.combine(now.astimezone(NEPAL).date() + timedelta(days=1), time.min, NEPAL)
        pin = f"{secrets.randbelow(10**12):012d}"
        grant = IndependentBoardPass.objects.create(
            classroom=room, teacher=request.user, pin_digest=digest("pin", pin), expires_at=midnight,
            credential_binding=credential_binding(request.user),
        )
        return no_store_response({"pin": pin, "id": str(grant.pk), "expires_at": midnight})

    @transaction.atomic
    def delete(self, request, class_id):
        room = get_object_or_404(Classroom.objects.select_for_update(), pk=class_id)
        grant = get_object_or_404(IndependentBoardPass.objects.select_for_update(),
                                  classroom=room, teacher=request.user)
        if str(grant.pk) != request.data.get("id"):
            return no_store_response({"detail": "This PIN changed. Refresh the panel."}, 409)
        close_pass(grant)
        return no_store_response({"closed": True})


def board_access(request, shift_id=None, *, lock=False):
    token = request.COOKIES.get(COOKIE)
    if not token:
        raise PermissionDenied
    grants = IndependentBoardPass.objects.filter(token_digest=digest("token", token))
    if shift_id:
        grants = grants.filter(pk=shift_id)
    if lock:
        room_id = grants.values_list("classroom_id", flat=True).first()
        if not room_id:
            raise PermissionDenied
        Classroom.objects.select_for_update().get(pk=room_id)
        grants = grants.select_for_update()
    else:
        grants = grants.select_related("session", "teacher", "classroom")
    grant = grants.first()
    if (not grant or grant.expires_at <= timezone.now() or not eligible(grant.classroom, grant.teacher)
            or not constant_time_compare(grant.credential_binding, credential_binding(grant.teacher))):
        raise PermissionDenied
    if lock:
        grant.session = TeachingSession.objects.select_for_update().get(pk=grant.session_id)
    lesson = grant.session
    if (not lesson or lesson.status != "active" or lesson.classroom_id != grant.classroom_id
            or lesson.started_by_id != grant.teacher_id
            or lesson.current_stage.get("board_turn") != {"independent": str(grant.pk)}):
        raise PermissionDenied
    return grant


def receipt(grant):
    return no_store_response({
        "id": str(grant.pk), "independent": True, "class_id": str(grant.classroom_id),
        "class_name": grant.classroom.name, "class_subject": grant.classroom.subject,
        "current_teacher_id": str(grant.teacher_id), "teaching_started_at": grant.session.started_at,
        "expires_at": grant.expires_at,
    })


class IndependentClaimView(RestrictedBoardAPIView):
    def get(self, request):
        return receipt(board_access(request)) if request.COOKIES.get(COOKIE) else no_store_response({})

    @transaction.atomic
    def post(self, request):
        count_attempt("independent-claim:" + digest("ip", request.META.get("REMOTE_ADDR", "")), 30, 300)
        pin = request.data.get("pin") if isinstance(request.data, dict) else None
        denied = no_store_response({"detail": "Invalid, expired or already used PIN."}, 403)
        if not isinstance(pin, str) or len(pin) != 12 or not pin.isascii() or not pin.isdecimal():
            return denied
        if request.COOKIES.get(COOKIE):
            try:
                board_access(request)
            except PermissionDenied:
                pass
            else:
                return no_store_response({"detail": "Finish the current board lesson first."}, 409)
        class_code = request.data.get("class_code")
        class_id = request.data.get("class_id")
        choose = request.data.get("choose_class") is True
        portable = choose or bool(class_id) or (isinstance(class_code, str) and bool(class_code.strip()))
        now = timezone.now()
        if portable:
            from .portable_pin import teacher_for_pin
            teacher = teacher_for_pin(now.astimezone(NEPAL).date(), pin)
            if teacher is None or not teacher.is_active or not has_teaching_entitlement(teacher):
                return denied
            from .personal_routine import personal_classes
            if choose:
                return no_store_response({"classes": list(personal_classes(teacher).values(
                    "id", "name", "institution",
                ))})
            rooms = Classroom.objects.select_for_update().filter(organization__isnull=True)
            try:
                room = (rooms.filter(pk=class_id) if class_id else
                        rooms.filter(class_code__iexact=class_code.strip())).first()
            except (ValidationError, ValueError, TypeError):
                return denied
            # Recheck after waiting for the room lock; rotation can win that race.
            teacher = teacher_for_pin(timezone.now().astimezone(NEPAL).date(), pin, lock=True)
            if room is None or teacher is None or not eligible(room, teacher):
                return denied
            # Never replace a live lesson, including a personal-device lesson.
            finish_expired_boards(room)
            if TeachingSession.objects.filter(classroom=room, status="active").exists():
                return no_store_response({"detail": "Finish the current lesson first."}, 409)
            existing = IndependentBoardPass.objects.select_for_update().filter(
                classroom=room, teacher=teacher,
            ).first()
            if existing:
                existing.delete()
            grant = IndependentBoardPass.objects.create(
                classroom=room, teacher=teacher, expires_at=now + timedelta(hours=24),
                credential_binding=credential_binding(teacher),
            )
        else:
            pending = IndependentBoardPass.objects.filter(pin_digest=digest("pin", pin), session=None)
            room_id = pending.values_list("classroom_id", flat=True).first()
            if not room_id:
                return denied
            room = Classroom.objects.select_for_update().get(pk=room_id)
            grant = pending.select_for_update().filter(classroom=room).first()
            now = timezone.now()
            if (not grant or grant.expires_at <= now or not eligible(room, grant.teacher)
                    or not constant_time_compare(grant.credential_binding, credential_binding(grant.teacher))):
                return denied
        finish_expired_boards(room)
        try:
            lesson = start_teaching_session(classroom=room, user=grant.teacher, mode="classroom")
        except ValidationError:
            if portable:
                grant.delete()
            return no_store_response({"detail": "Finish the current lesson first."}, 409)
        lesson.current_stage = {"board_turn": {"independent": str(grant.pk)}}
        lesson.save(update_fields=["current_stage"])
        token = secrets.token_urlsafe(32)
        grant.session = lesson
        grant.pin_digest = None
        grant.token_digest = digest("token", token)
        if not portable:
            grant.expires_at = min(grant.expires_at, now + timedelta(hours=4))
        grant.save()
        if SESSION_KEY in request._request.session:
            logout(request._request)
        response = receipt(grant)
        response.set_cookie(COOKIE, token, httponly=True, path=ROOT, samesite=settings.SESSION_COOKIE_SAMESITE,
                            secure=settings.SESSION_COOKIE_SECURE or not settings.DEBUG,
                            max_age=int((grant.expires_at - now).total_seconds()))
        return response


class IndependentMemoryView(RestrictedBoardAPIView):
    finish = False

    def get(self, request, shift_id):
        grant = board_access(request, shift_id)
        return no_store_response(serialize_board_lesson(grant, grant.teacher, grant.session, grant.session))

    def post(self, request, shift_id):
        try:
            return self.write(request, shift_id)
        except (BoardRevisionConflict, BoardSessionConflict):
            return no_store_response({"detail": "Lesson changed. Check the saved lesson before retrying."}, 409)
        except ValidationError as exc:
            return no_store_response({"detail": " ".join(exc.messages)}, 400)

    @transaction.atomic
    def write(self, request, shift_id):
        grant = board_access(request, shift_id, lock=True)
        if not isinstance(request.data, dict):
            raise ValidationError("Invalid checkpoint.")
        snapshot = request.data.get("snapshot")
        revision = request.data.get("expected_revision")
        lesson_id = request.data.get("expected_session_id")
        if type(revision) is not int or revision < 0:
            raise ValidationError("Invalid revision.")
        boards, pages, visits = validate_checkpoint(snapshot)
        attempt = snapshot.get("finish_attempt_id")
        if (self.finish and not _valid_finish_attempt(attempt)) or (not self.finish and attempt is not None):
            raise ValidationError("Invalid finish attempt.")
        identity = _checkpoint_identity(snapshot, revision, "finish" if self.finish else "checkpoint")
        result = save_locked_lesson(grant, grant.teacher, grant.session, snapshot, revision, lesson_id,
                                    boards, pages, visits, identity, self.finish, attempt)
        if self.finish:
            memory = end_teaching_session(session=grant.session, user=grant.teacher, title=grant.classroom.name)
            grant.delete()
            result.update(ended=True, memory_id=str(memory.pk), finish_attempt_id=attempt)
        response = no_store_response(result)
        if self.finish:
            response.delete_cookie(COOKIE, path=ROOT, samesite=settings.SESSION_COOKIE_SAMESITE)
        return response
