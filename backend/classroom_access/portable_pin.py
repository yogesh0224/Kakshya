"""A daily PIN authenticates a teacher only inside an already authorized class scope."""
import re
import uuid

from django.conf import settings
from django.core.exceptions import PermissionDenied
from django.db import IntegrityError, transaction
from django.utils.crypto import constant_time_compare, salted_hmac
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView
from authenticate.access import has_teaching_entitlement
from authenticate.models import User
from classrooms.models import Classroom
from .models import PortableTeacherPin, TeacherDailyPin
from .lobby_views import no_store_response, _count_attempt
from .attempt_throttle import AttemptBudgetResponseMixin
from .services import eligible_teacher, issue_teacher_daily_pin


def _digest(kind, value):
    return salted_hmac("portable-teacher-pin-" + kind, value,
                       secret=getattr(settings, "KAKSHYA_CLASS_PIN_PEPPER", "") or settings.SECRET_KEY,
                       algorithm="sha256").hexdigest()


def _code(record):
    teacher = record.teacher
    raw = _digest("derive-v2", f"{record.teacher_id}:{record.local_date}:{record.nonce}:"
                  f"{teacher.board_credential_epoch}:{teacher.password}")
    return f"{int(raw, 16) % 10**12:012d}"


def valid_code(pin):
    return isinstance(pin, str) and re.fullmatch(r"[0-9]{12}", pin) is not None


def matches_portable_pin(teacher, day, pin):
    current = teacher_for_pin(day, pin)
    return current is not None and current.pk == teacher.pk


def teacher_for_pin(day, pin, *, lock=False):
    if not valid_code(pin):
        return None
    records = PortableTeacherPin.objects.filter(local_date=day, verifier=_digest("lookup", pin))
    if lock:
        records = records.select_for_update()
    record = records.first()
    if not record:
        return None
    teacher = record.teacher
    if (not teacher.is_active or not has_teaching_entitlement(teacher)
            or not constant_time_compare(pin, _code(record))):
        return None
    return teacher


class PortableTeacherPinView(AttemptBudgetResponseMixin, APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        from .teaching_services import nepal_day
        _count_attempt(f"portable-pin:{request.user.pk}", 10, seconds=900)
        if not isinstance(request.data, dict):
            return no_store_response({"detail": "Invalid PIN request."}, 400)
        teacher = User.objects.get(pk=request.user.pk)
        if not teacher.is_active or not has_teaching_entitlement(teacher):
            raise PermissionDenied("Teaching access is required.")
        day = nepal_day()
        # Serialize on the portable credential, not the User row. A staff
        # PIN issuance may hold an institution lock and need a User FK lock.
        # Taking the User row first would invert that ordering.
        for _ in range(10):
            candidate = PortableTeacherPin(teacher=teacher, local_date=day, nonce=uuid.uuid4())
            candidate.verifier = _digest("lookup", _code(candidate))
            try:
                with transaction.atomic():
                    record, created = PortableTeacherPin.objects.get_or_create(
                        teacher=teacher, local_date=day,
                        defaults={"nonce": candidate.nonce, "verifier": candidate.verifier},
                    )
                break
            except IntegrityError:
                continue
        else:
            raise PermissionDenied("Could not allocate a PIN. Try again.")
        record = PortableTeacherPin.objects.select_for_update().get(pk=record.pk)
        if (not created and request.data.get("rotate") is True
                or record.verifier != _digest("lookup", _code(record))):
            for _ in range(10):
                record.nonce = uuid.uuid4()
                record.verifier = _digest("lookup", _code(record))
                try:
                    with transaction.atomic():
                        record.save(update_fields=["nonce", "verifier"])
                    break
                except IntegrityError:
                    continue
            else:
                raise PermissionDenied("Could not allocate a PIN. Try again.")
        # Keep existing institution-specific authority and revocation records.
        # An existing revoked grant stays revoked; the owner can restore access
        # using the existing institution workflow.
        classes = Classroom.objects.filter(
            organization__active=True, operational_status=Classroom.OperationalStatus.ACTIVE,
            memberships__user=teacher, memberships__role="teacher", memberships__status="active",
        ).select_related("organization").order_by("organization_id")
        from .section_shifts import cover_classes
        from classrooms.access import institution_member_allowed
        covers = list(cover_classes(teacher, day).select_related('organization'))
        def allowed(klass):
            return eligible_teacher(teacher, klass) or (
                klass in covers and institution_member_allowed(klass, teacher, 'teacher')
                and cover_classes(teacher, day, klass.organization).filter(pk=klass.pk).exists())
        seen = set()
        for room in [*classes, *covers]:
            org = room.organization
            if org.pk in seen or not allowed(room):
                continue
            seen.add(org.pk)
            if not TeacherDailyPin.objects.filter(institution=org, teacher=teacher, local_date=day).exists():
                # Recheck under the same institution lock as a scope revocation.
                from operations.models import Institution
                room.organization = Institution.objects.select_for_update().get(pk=org.pk)
                if not allowed(room):
                    continue
                if not TeacherDailyPin.objects.filter(institution=org, teacher=teacher, local_date=day).exists():
                    issue_teacher_daily_pin(coordinator=teacher, institution=org,
                                            teacher=teacher, on_date=day, self_service=True)
        teacher.refresh_from_db(fields=["is_active", "password", "board_credential_epoch"])
        record.teacher = teacher
        if (not teacher.is_active or not has_teaching_entitlement(teacher)
                or not constant_time_compare(record.verifier, _digest("lookup", _code(record)))):
            raise PermissionDenied("Teaching access is required.")
        return no_store_response({"pin": _code(record), "local_date": day.isoformat()})
