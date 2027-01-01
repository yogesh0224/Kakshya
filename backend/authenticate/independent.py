"""Independent plans are opt-in. A blank plan always preserves legacy policy."""
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from .models import EmailVerificationState, TeachingAccessRequest, TeachingEntitlement

MIB = 1024 ** 2
RECOVERY_DAYS = 7


def limits_for(plan):
    if plan not in ("free", "extended"):
        return None
    free = plan == "free"
    return {
        "plan": plan,
        "memory_days": 7 if free else 90,
        "files": 5 if free else 100,
        "file_bytes": min(settings.KAKSHYA_MAX_UPLOAD_BYTES, (10 if free else 50) * MIB),
        "storage_bytes": min(settings.KAKSHYA_TEACHER_ASSET_QUOTA_BYTES, (50 if free else 2048) * MIB),
    }


def account_limits(user):
    # Pausing teaching must not turn a final save into an unlimited lesson.
    plan = TeachingEntitlement.objects.filter(user=user).values_list("independent_plan", flat=True).first()
    return limits_for(plan)


def lesson_deadline(session, ended_at):
    if session.classroom.organization_id:
        return None
    limits = account_limits(session.started_by_id)
    return ended_at + timedelta(days=limits["memory_days"]) if limits else None


def can_start_free(user, entitlement, record):
    if (entitlement or not user.self_service_account or not user.is_active or user.is_staff
            or user.is_superuser or user.must_change_password or not user.email
            or (record and record.status != TeachingAccessRequest.Status.PENDING)):
        return False
    return EmailVerificationState.objects.filter(
        user=user, verified_at__isnull=False, verified_email__iexact=user.email,
    ).exists()


def independent_status(user, entitlement, record):
    if can_start_free(user, entitlement, record):
        return {"can_start_free": True, "limits": limits_for("free")}
    if entitlement and entitlement.enabled and entitlement.independent_plan:
        return {
            "limits": limits_for(entitlement.independent_plan),
            "extension_status": record.status if record else None,
        }
    return {}


def activate_free(user):
    TeachingEntitlement.objects.create(
        user=user, enabled=True, independent_plan="free", enabled_at=timezone.now(),
    )
