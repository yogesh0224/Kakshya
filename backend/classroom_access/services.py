"""Coordinator-only preparation of portable institutional classroom sessions.

These services do NOT authenticate a board or authorize teaching. PINs are
secondary secrets whose verification will be usable only from an activated
classroom shift in a later, separately audited implementation phase.
"""
import hashlib
import hmac
import re
import secrets
from datetime import date, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import IntegrityError, transaction
from django.db import models
from django.utils import timezone

from classrooms.access import active_teacher_membership, classroom_accepts_changes
from classrooms.models import Classroom
from authenticate.access import has_teaching_entitlement
from operations.models import Institution, InstitutionMembership

from .models import (
    ClassAccount, ClassShift, ClassroomAccessAudit, TeacherDailyPin, TeachingPeriod,
)


MANAGER_ROLES = (
    InstitutionMembership.Role.OWNER,
    InstitutionMembership.Role.COORDINATOR,
)


def require_coordinator(user, institution):
    if not getattr(user, "is_authenticated", False) or not institution.active:
        raise PermissionDenied("An active institution coordinator is required.")
    # The account itself might have been disabled after request auth. Read
    # current DB state rather than relying on the cached in-memory User.
    if not InstitutionMembership.objects.filter(
        institution=institution, user=user, user__is_active=True,
        active=True, role__in=MANAGER_ROLES,
    ).exists():
        raise PermissionDenied("An active institution coordinator is required.")


def require_class_coordinator(user, classroom):
    if not classroom.organization_id or not classroom.organization.active:
        raise PermissionDenied("Institution-owned classrooms only.")
    require_coordinator(user, classroom.organization)


def _has_cover(institution, teacher, on_date):
    from .section_shifts import cover_classes
    return cover_classes(teacher, on_date, institution).filter(organization=institution).exists()


def eligible_teacher(teacher, classroom):
    return (
        classroom_accepts_changes(classroom)
        and bool(getattr(teacher, "is_active", False))
        and active_teacher_membership(teacher, classroom) is not None
    )


def audit(*, institution, actor, action, classroom=None, target_id=""):
    ClassroomAccessAudit.objects.create(
        institution=institution, classroom=classroom, actor=actor,
        action=action, target_id=str(target_id)[:64],
    )


@transaction.atomic
def issue_class_account(*, coordinator, classroom):
    """Return a new password exactly once, never its hash or the old secret."""
    require_class_coordinator(coordinator, classroom)
    classroom = Classroom.objects.select_for_update().get(pk=classroom.pk)
    if not classroom.organization_id:
        raise PermissionDenied("Institution-owned classrooms only.")
    institution = Institution.objects.select_for_update().get(pk=classroom.organization_id)
    require_coordinator(coordinator, institution)
    password = secrets.token_urlsafe(24)
    stored = ClassAccount.objects.select_for_update().filter(classroom=classroom).first()
    if stored is None:
        stored = ClassAccount.objects.create(
            classroom=classroom,
            login_name=f"class-{classroom.pk.hex}",
            password_hash=make_password(password),
        )
        event = "class_account_created"
    else:
        stored.password_hash = make_password(password)
        stored.generation += 1
        stored.enabled = True
        stored.rotated_at = timezone.now()
        stored.save(update_fields=[
            "password_hash", "generation", "enabled", "rotated_at",
        ])
        event = "class_account_rotated"
    audit(
        institution=classroom.organization, classroom=classroom, actor=coordinator,
        action=event, target_id=stored.pk,
    )
    return {"id": str(stored.pk), "login_name": stored.login_name, "password": password}


def _pin_hmac(institution_id, on_date, pin):
    # Keep this pepper out of PostgreSQL. A separate production secret is
    # strongly recommended because four digits can be enumerated otherwise.
    pepper = getattr(settings, "KAKSHYA_CLASS_PIN_PEPPER", "") or settings.SECRET_KEY
    message = f"kakshya-v1:{institution_id}:{on_date.isoformat()}:{pin}"
    return hmac.new(
        str(pepper).encode("utf-8"), message.encode("utf-8"), hashlib.sha256,
    ).hexdigest()


def _valid_date(value):
    if not isinstance(value, date) or hasattr(value, "hour"):
        raise ValidationError("Supply the institution-local teaching date.")
    return value


@transaction.atomic
def issue_teacher_daily_pin(*, coordinator, institution, teacher, on_date, self_service=False):
    """One four-digit secret per teacher/institution/day; collision-safe.

    An assigned teacher may rotate ONLY their own code through the authenticated
    institution workspace. Coordinators still use the staff-only API.
    """
    if self_service:
        if not getattr(coordinator, "is_authenticated", False) or coordinator.pk != teacher.pk:
            raise PermissionDenied("You may issue only your own daily PIN.")
    on_date = _valid_date(on_date)
    # Serialize authority and assignment checks with institution revocation.
    # For delegated issuance, the issuer must STILL be coordinator/owner
    # after obtaining this lock, not merely before a concurrent removal.
    institution = Institution.objects.select_for_update().get(pk=institution.pk)
    if not institution.active:
        raise PermissionDenied("This institution is inactive.")
    if not self_service:
        require_coordinator(coordinator, institution)
    teacher.refresh_from_db(fields=["is_active"])
    if not teacher.is_active or not has_teaching_entitlement(teacher):
        raise ValidationError("An active teacher with teaching entitlement is required.")
    membership = InstitutionMembership.objects.filter(
        institution=institution, user=teacher, active=True,
        role__in=(
            InstitutionMembership.Role.TEACHER,
            InstitutionMembership.Role.COORDINATOR,
            InstitutionMembership.Role.OWNER,
        ),
    ).exists()
    if not membership or not Classroom.objects.filter(
        organization=institution,
        operational_status=Classroom.OperationalStatus.ACTIVE,
        memberships__user=teacher,
        memberships__role="teacher",
        memberships__status="active",
    ).exists() and not _has_cover(institution, teacher, on_date):
        raise ValidationError("Teacher must be actively assigned to an institution class.")

    record = TeacherDailyPin.objects.select_for_update().filter(
        institution=institution, teacher=teacher, local_date=on_date,
    ).first()
    for _ in range(150):
        pin = f"{secrets.randbelow(10000):04d}"
        digest = _pin_hmac(institution.pk, on_date, pin)
        if (record and hmac.compare_digest(record.pin_verifier, digest)) or TeacherDailyPin.objects.filter(
            institution=institution, local_date=on_date, pin_verifier=digest,
        ).exclude(pk=record.pk if record else None).exists():
            continue
        try:
            # A savepoint also handles the unique constraint gracefully.
            with transaction.atomic():
                if record:
                    record.pin_verifier = digest
                    record.revoked_at = None
                    record.issued_by = coordinator
                    record.generation += 1
                    record.issued_at = timezone.now()
                    record.save(update_fields=[
                        "pin_verifier", "revoked_at", "issued_by", "generation", "issued_at",
                    ])
                else:
                    record = TeacherDailyPin.objects.create(
                        institution=institution, teacher=teacher, local_date=on_date,
                        pin_verifier=digest, issued_by=coordinator,
                    )
            audit(
                institution=institution, actor=coordinator,
                action="teacher_daily_pin_self_issued" if self_service else "teacher_daily_pin_issued",
                target_id=record.pk,
            )
            return {"teacher_id": str(teacher.pk), "local_date": on_date.isoformat(), "pin": pin}
        except IntegrityError:
            # Candidate was claimed concurrently: choose another one.
            continue
    raise ValidationError("Could not allocate a unique PIN. Try again.")


@transaction.atomic
def recover_teacher_daily_pin(*, institution, teacher, on_date):
    """Reveal an issued daily PIN to its authenticated owner, without storage changes.

    Because this secondary code has only 10,000 possibilities, the server
    holding the independent HMAC pepper can match the stored verifier against
    every candidate. Never expose this function on board or coordinator APIs.
    The personal HTTP endpoint is authenticated, CSRF-protected, rate-limited
    and returns no-store responses. Missing/rotated/revoked codes cannot be
    recovered through this method.
    """
    on_date = _valid_date(on_date)
    # The HTTP view's initial _assigned() check is not sufficient: a teacher
    # can be revoked while that request waits to reveal a secret. Serialize
    # the CURRENT account, institution and assignment checks with PIN removal
    # and rotation. This is never a board/public anonymous endpoint.
    if not getattr(teacher, "is_authenticated", False):
        raise PermissionDenied("Only the teacher may view their active PIN.")
    institution = Institution.objects.select_for_update().get(pk=institution.pk)
    teacher.refresh_from_db(fields=["is_active"])
    if not institution.active or not teacher.is_active or not has_teaching_entitlement(teacher):
        raise PermissionDenied("Only an actively assigned teacher can view this PIN.")
    if not InstitutionMembership.objects.filter(
        institution=institution, user=teacher, active=True,
        role__in=(
            InstitutionMembership.Role.TEACHER,
            InstitutionMembership.Role.COORDINATOR,
            InstitutionMembership.Role.OWNER,
        ),
    ).exists() or not Classroom.objects.filter(
        organization=institution,
        operational_status=Classroom.OperationalStatus.ACTIVE,
        memberships__user=teacher,
        memberships__role="teacher",
        memberships__status="active",
    ).exists() and not _has_cover(institution, teacher, on_date):
        raise PermissionDenied("Only an actively assigned teacher can view this PIN.")
    record = TeacherDailyPin.objects.select_for_update().filter(
        institution=institution, teacher=teacher, local_date=on_date,
        revoked_at__isnull=True,
    ).first()
    if record is None:
        raise ValidationError("Today's PIN has not been generated. Choose Get my PIN.")
    # Never cache the plaintext in a model, Redis, response cache or database.
    for candidate in range(10000):
        pin = f"{candidate:04d}"
        if hmac.compare_digest(
            record.pin_verifier, _pin_hmac(institution.pk, on_date, pin),
        ):
            audit(
                institution=institution, actor=teacher,
                action="teacher_daily_pin_self_viewed", target_id=record.pk,
            )
            return {"pin": pin, "local_date": on_date.isoformat()}
    raise ValidationError(
        "Today's PIN cannot be recovered with the current server key. Replace it to continue."
    )


def check_teacher_daily_pin(*, institution, teacher, on_date, pin):
    """Verification primitive, NOT a public board authorization endpoint.

    A PIN-checking HTTP handler MUST require a valid restricted board cookie,
    an assigned teacher, local shift date/time, tight attempt limits, and a
    class-scoped teaching grant. Planned shifts may open *atomically* on paired
    physical boards. Legacy class-login boards still need QR approval.
    """
    if not isinstance(pin, str) or not re.fullmatch(r"(?:[0-9]{4}|[0-9]{12})", pin):
        return False
    if not isinstance(on_date, date) or hasattr(on_date, "hour"):
        return False
    record = TeacherDailyPin.objects.filter(
        institution=institution, teacher=teacher,
        local_date=on_date, revoked_at__isnull=True,
    ).first()
    if record is None or not institution.active or not teacher.is_active:
        return False
    if not has_teaching_entitlement(teacher):
        return False
    if not InstitutionMembership.objects.filter(
        institution=institution, user=teacher, active=True,
        role__in=(
            InstitutionMembership.Role.TEACHER,
            InstitutionMembership.Role.COORDINATOR,
            InstitutionMembership.Role.OWNER,
        ),
    ).exists():
        return False
    # A previously issued PIN is no longer valid after all institutional
    # class-teacher assignments are revoked. Period-specific checks remain
    # mandatory in the future teaching-grant endpoint.
    if not Classroom.objects.filter(
        organization=institution,
        operational_status=Classroom.OperationalStatus.ACTIVE,
        memberships__user=teacher,
        memberships__role="teacher",
        memberships__status="active",
    ).exists() and not _has_cover(institution, teacher, on_date):
        return False
    if len(pin) == 12:
        from .portable_pin import matches_portable_pin
        return matches_portable_pin(teacher, on_date, pin)
    return hmac.compare_digest(
        record.pin_verifier, _pin_hmac(institution.pk, on_date, pin),
    )


@transaction.atomic
def revoke_teacher_pins_for_membership_change(*, institution, teacher, actor):
    """Retire issued PINs after institution teaching access is removed.

    The caller must first lock the Institution row, matching PIN issuance.
    Old PINs cannot become usable again when a teacher is later reattached.
    Do not discard the TeachingEntitlement or affect other institutions.
    """
    records = list(TeacherDailyPin.objects.select_for_update().filter(
        institution=institution, teacher=teacher, revoked_at__isnull=True,
    ))
    for record in records:
        record.revoked_at = timezone.now()
        record.generation += 1
        record.save(update_fields=["revoked_at", "generation"])
        audit(
            institution=institution, actor=actor,
            action="teacher_daily_pin_revoked_on_access_removal",
            target_id=record.pk,
        )
    return len(records)


@transaction.atomic
def revoke_teacher_daily_pin(*, coordinator, institution, teacher, on_date):
    on_date = _valid_date(on_date)
    institution = Institution.objects.select_for_update().get(pk=institution.pk)
    require_coordinator(coordinator, institution)
    record = TeacherDailyPin.objects.select_for_update().filter(
        institution=institution, teacher=teacher, local_date=on_date,
        revoked_at__isnull=True,
    ).first()
    if record is None:
        return False
    record.revoked_at = timezone.now()
    record.generation += 1
    record.save(update_fields=["revoked_at", "generation"])
    audit(
        institution=institution, actor=coordinator,
        action="teacher_daily_pin_revoked", target_id=record.pk,
    )
    return True


def _aware(value):
    if timezone.is_naive(value):
        raise ValidationError("Scheduled start and end must have a timezone.")
    return value


def _lock_shift_authority(*, coordinator, classroom):
    # Caller holds class and, for existing shifts, shift first. Roster
    # removal and account suspension serialize on the institution.
    if not classroom.organization_id:
        raise PermissionDenied("Institution-owned classrooms only.")
    institution = Institution.objects.select_for_update().get(pk=classroom.organization_id)
    classroom.organization = institution
    require_class_coordinator(coordinator, classroom)
    if not classroom_accepts_changes(classroom):
        raise ValidationError("The class is not active.")
    return institution


@transaction.atomic
def create_shift(*, coordinator, classroom, label, local_date, opens_at, closes_at,
                 timezone_name="Asia/Kathmandu"):
    require_class_coordinator(coordinator, classroom)
    if not classroom_accepts_changes(classroom):
        raise ValidationError("The class is not active.")
    label = str(label or "").strip()
    if not label or len(label) > 80:
        raise ValidationError("Specify a shift label (1–80 characters).")
    local_date = _valid_date(local_date)
    opens_at, closes_at = _aware(opens_at), _aware(closes_at)
    if not opens_at < closes_at <= opens_at + timedelta(days=1):
        raise ValidationError("Shift end must be after start and within 24 hours.")
    try:
        tz = ZoneInfo(timezone_name)
    except (ZoneInfoNotFoundError, ValueError, TypeError):
        raise ValidationError("Unknown institutional timezone.")
    if opens_at.astimezone(tz).date() != local_date:
        raise ValidationError("Shift start must be on the stated local date.")
    classroom = Classroom.objects.select_for_update().get(pk=classroom.pk)
    _lock_shift_authority(coordinator=coordinator, classroom=classroom)
    if ClassShift.objects.filter(
        classroom=classroom, local_date=local_date, label=label,
    ).exists():
        raise ValidationError("This class already has a shift with that label on this date.")
    # An overnight one-off can overlap the next local day's shift.
    if ClassShift.objects.filter(
        classroom=classroom,
    ).exclude(status=ClassShift.Status.CANCELLED).filter(
        opens_at__lt=closes_at, closes_at__gt=opens_at,
    ).exists():
        raise ValidationError("This class already has an overlapping shift.")
    from .section_shifts import guard_dated
    guard_dated(classroom, opens_at, closes_at)
    shift = ClassShift.objects.create(
        classroom=classroom, label=label, local_date=local_date,
        timezone_name=timezone_name, opens_at=opens_at, closes_at=closes_at,
    )
    audit(
        institution=classroom.organization, classroom=classroom,
        actor=coordinator, action="class_shift_created", target_id=shift.pk,
    )
    return shift


@transaction.atomic
def update_shift(*, coordinator, shift, label, local_date, opens_at, closes_at,
                 expected_revision, now=None):
    """Change only a future planned shift. Never move active or historic lessons."""
    # Same lock order as create_shift: class first, shift second.
    classroom = Classroom.objects.select_for_update().get(pk=shift.classroom_id)
    shift = ClassShift.objects.select_for_update().get(pk=shift.pk, classroom=classroom)
    _lock_shift_authority(coordinator=coordinator, classroom=classroom)
    from operations.models import SectionOpening
    if SectionOpening.objects.filter(pk=shift.pk).exists():
        raise ValidationError("Change this lesson in Academics → Routine.")
    now = now or timezone.now()
    if shift.status != ClassShift.Status.PLANNED or now >= shift.opens_at:
        raise ValidationError("Only planned shifts that have not started can be edited.")
    if type(expected_revision) is not int or expected_revision != shift.revision:
        raise ValidationError("This shift was changed elsewhere. Refresh and try again.")

    label = str(label or "").strip()
    if not label or len(label) > 80:
        raise ValidationError("Specify a shift label (1–80 characters).")
    local_date = _valid_date(local_date)
    opens_at, closes_at = _aware(opens_at), _aware(closes_at)
    if not now < opens_at < closes_at <= opens_at + timedelta(days=1):
        raise ValidationError("Shift must start in the future and end within 24 hours.")
    try:
        tz = ZoneInfo(shift.timezone_name)
    except (ZoneInfoNotFoundError, ValueError, TypeError):
        raise ValidationError("Unknown institutional timezone.")
    if opens_at.astimezone(tz).date() != local_date:
        raise ValidationError("Shift start must be on the stated local date.")

    other_shifts = ClassShift.objects.filter(classroom=classroom).exclude(pk=shift.pk)
    if other_shifts.filter(local_date=local_date, label=label).exists():
        raise ValidationError("This class already has a shift with that label on this date.")
    if other_shifts.exclude(status=ClassShift.Status.CANCELLED).filter(
        opens_at__lt=closes_at, closes_at__gt=opens_at,
    ).exists():
        raise ValidationError("This class already has an overlapping shift.")
    # Retain legacy scheduled periods; never strand an existing period.
    if shift.periods.exclude(status=TeachingPeriod.Status.CANCELLED).filter(
        models.Q(scheduled_start_at__lt=opens_at) |
        models.Q(scheduled_end_at__gt=closes_at) |
        models.Q(effective_start_at__lt=opens_at) |
        models.Q(effective_end_at__gt=closes_at)
    ).exists():
        raise ValidationError("Existing teaching periods must remain inside the shift.")

    from .section_shifts import guard_dated
    guard_dated(classroom, opens_at, closes_at)
    shift.label, shift.local_date = label, local_date
    shift.opens_at, shift.closes_at = opens_at, closes_at
    shift.revision += 1
    # QR and typed codes refer to the previous time/label. Revoke them atomically
    # while holding the same shift lock used by challenge creation/approval.
    from .models import ShiftActivationChallenge
    ShiftActivationChallenge.objects.filter(
        shift=shift, consumed_at__isnull=True,
    ).update(consumed_at=now)
    shift.save(update_fields=[
        "label", "local_date", "opens_at", "closes_at", "revision",
    ])
    audit(
        institution=classroom.organization, classroom=classroom,
        actor=coordinator, action="class_shift_updated", target_id=shift.pk,
    )
    return shift


@transaction.atomic
def cancel_shift(*, coordinator, shift, expected_revision, now=None):
    """Safely cancel an unopened future shift, without deleting any records."""
    # Match the class -> shift lock ordering used by edits and QR approval.
    classroom = Classroom.objects.select_for_update().get(pk=shift.classroom_id)
    shift = ClassShift.objects.select_for_update().get(
        pk=shift.pk, classroom=classroom,
    )
    _lock_shift_authority(coordinator=coordinator, classroom=classroom)
    from operations.models import SectionOpening
    if SectionOpening.objects.filter(pk=shift.pk).exists():
        raise ValidationError("Change this lesson in Academics → Routine.")
    now = now or timezone.now()
    if shift.status != ClassShift.Status.PLANNED or now >= shift.opens_at:
        raise ValidationError(
            "Only scheduled shifts that have not started may be cancelled."
        )
    if type(expected_revision) is not int or expected_revision != shift.revision:
        raise ValidationError("This shift changed elsewhere. Refresh and try again.")
    # Do not destroy period, teacher or historical records. Revoked challenges
    # cannot be used to open a now-cancelled shift.
    from .models import ShiftActivationChallenge
    ShiftActivationChallenge.objects.filter(
        shift=shift, consumed_at__isnull=True,
    ).update(consumed_at=now)
    shift.status = ClassShift.Status.CANCELLED
    shift.revision += 1
    shift.save(update_fields=["status", "revision"])
    audit(
        institution=classroom.organization, classroom=classroom,
        actor=coordinator, action="class_shift_cancelled", target_id=shift.pk,
    )
    return shift


@transaction.atomic
def create_period(*, coordinator, shift, teacher, position, subject,
                  starts_at, ends_at):
    # Class before shift, matching claims and timetable mutations. Creating
    # the period's audit row also references this class, so do not wait on
    # its FK while holding only the shift lock.
    classroom = Classroom.objects.select_for_update().get(pk=shift.classroom_id)
    shift = ClassShift.objects.select_for_update().get(pk=shift.pk, classroom=classroom)
    _lock_shift_authority(coordinator=coordinator, classroom=classroom)
    teacher.refresh_from_db(fields=["is_active"])
    if shift.status != ClassShift.Status.PLANNED:
        raise ValidationError("Only planned shifts can be edited.")
    if not eligible_teacher(teacher, shift.classroom):
        raise ValidationError("This teacher is not authorized for this class.")
    # Form-encoded Django/DRF requests provide numeric fields as strings.
    # Normalize plain decimal text, but reject booleans, floats and junk.
    if isinstance(position, str) and re.fullmatch(r"[0-9]{1,2}", position.strip()):
        position = int(position.strip())
    if not isinstance(position, int) or isinstance(position, bool) or not 1 <= position <= 30:
        raise ValidationError("Period position must be between 1 and 30.")
    subject = str(subject or "").strip()
    if not subject or len(subject) > 180:
        raise ValidationError("Specify the subject (1–180 characters).")
    starts_at, ends_at = _aware(starts_at), _aware(ends_at)
    if not shift.opens_at <= starts_at < ends_at <= shift.closes_at:
        raise ValidationError("Period must fit inside its class shift.")
    from .section_shifts import guard_dated
    guard_dated(classroom, starts_at, ends_at, teacher.pk)
    if TeachingPeriod.objects.filter(shift=shift, position=position).exists():
        raise ValidationError("This shift already contains that period number.")
    if TeachingPeriod.objects.filter(
        shift=shift, scheduled_start_at__lt=ends_at,
        scheduled_end_at__gt=starts_at,
    ).exclude(status=TeachingPeriod.Status.CANCELLED).exists():
        raise ValidationError("This period overlaps another class period.")
    # Period numbering must agree with the actual chronological order.
    if TeachingPeriod.objects.filter(
        shift=shift, position__lt=position, scheduled_start_at__gte=starts_at,
    ).exists() or TeachingPeriod.objects.filter(
        shift=shift, position__gt=position, scheduled_start_at__lte=starts_at,
    ).exists():
        raise ValidationError("Period numbers must follow scheduled start time.")
    period = TeachingPeriod.objects.create(
        shift=shift, teacher=teacher, position=position, subject=subject,
        scheduled_start_at=starts_at, scheduled_end_at=ends_at,
        effective_start_at=starts_at, effective_end_at=ends_at,
    )
    audit(
        institution=shift.classroom.organization, classroom=shift.classroom,
        actor=coordinator, action="teaching_period_created", target_id=period.pk,
    )
    return period


@transaction.atomic
def borrow_next_period_minutes(*, period, minutes, minimum_next_minutes=25):
    """Internal scheduling primitive. Not exposed to PIN or board APIs yet."""
    if minutes not in (5, 10):
        raise ValidationError("Only five or ten additional minutes may be requested.")
    shift = ClassShift.objects.select_for_update().get(pk=period.shift_id)
    current = TeachingPeriod.objects.select_for_update().get(pk=period.pk)
    next_period = TeachingPeriod.objects.select_for_update().filter(
        shift=shift, position__gt=current.position,
    ).order_by("position").first()
    if current.status != TeachingPeriod.Status.ACTIVE or shift.status != ClassShift.Status.ACTIVE:
        raise ValidationError("An active teaching period and shift are required.")
    if not next_period:
        raise ValidationError("No next period to borrow from.")
    if next_period.status != TeachingPeriod.Status.SCHEDULED:
        raise ValidationError("The immediately next period is already underway or unavailable.")
    if current.effective_end_at != next_period.effective_start_at:
        raise ValidationError("Only adjacent periods can exchange time.")
    borrowed_so_far = int((current.effective_end_at - current.scheduled_end_at).total_seconds() / 60)
    if borrowed_so_far + minutes > 10:
        raise ValidationError("This period has reached its extension limit.")
    new_end = current.effective_end_at + timedelta(minutes=minutes)
    new_next_start = next_period.effective_start_at + timedelta(minutes=minutes)
    if new_end > shift.closes_at or (
        next_period.effective_end_at - new_next_start
    ).total_seconds() < minimum_next_minutes * 60:
        raise ValidationError("Extension would shorten the next period too much.")
    current.effective_end_at = new_end
    next_period.effective_start_at = new_next_start
    current.revision += 1
    next_period.revision += 1
    current.save(update_fields=["effective_end_at", "revision"])
    next_period.save(update_fields=["effective_start_at", "revision"])
    # Future controller must deliver an affected-teacher notification and audit
    # before exposing this internal primitive as a user action.
    return current, next_period
