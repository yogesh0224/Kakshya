"""Billing guardrails for original Library uploads.

This covers uploaded ResourceAsset bytes only: PostgreSQL lesson ink, PDF
render derivatives, backups, and bandwidth must be budgeted independently.
The per-user lock makes the aggregate + admission decision serializable for
uploads through the supported API without a schema migration.
"""
from django.conf import settings
from django.db import transaction
from django.db.models import Count, Sum

from authenticate.independent import account_limits
from authenticate.models import User
from authenticate.access import has_teaching_entitlement
from django.utils.crypto import constant_time_compare
from rest_framework.exceptions import PermissionDenied
from .models import ResourceAsset


def original_upload_usage(user):
    aggregate = ResourceAsset.objects.filter(uploaded_by=user).aggregate(
        asset_count=Count("id"),
        original_upload_bytes=Sum("size_bytes"),
    )
    used = int(aggregate["original_upload_bytes"] or 0)
    limits = account_limits(user)
    quota = limits["storage_bytes"] if limits else settings.KAKSHYA_TEACHER_ASSET_QUOTA_BYTES
    return {
        **({"limits": limits} if limits else {}),
        "asset_count": aggregate["asset_count"],
        "original_upload_bytes": used,
        "original_upload_quota_bytes": quota,
        "original_upload_remaining_bytes": max(0, quota - used),
    }


def create_asset_with_budget(*, user, serializer):
    """Return (asset, usage) or (None, usage) if the budget is exhausted.

    The lock is taken on the account row rather than the existing assets:
    locking only asset rows fails for the first concurrent upload by a user.
    All budget-enforced upload requests for one teacher share this lock.
    """
    with transaction.atomic():
        locked = User.objects.select_for_update().get(pk=user.pk)
        if (not locked.is_active or not has_teaching_entitlement(locked)
                or not constant_time_compare(locked.get_session_auth_hash(), user.get_session_auth_hash())):
            raise PermissionDenied("Active teaching access is required to upload Library files.")
        usage = original_upload_usage(locked)
        incoming = int(serializer.validated_data["file"].size)
        limits = usage.get("limits")
        if limits and (usage["asset_count"] >= limits["files"] or incoming > limits["file_bytes"]):
            return None, usage
        if incoming > usage["original_upload_remaining_bytes"]:
            return None, usage
        asset = serializer.save(uploaded_by=locked)
        usage = {
            **usage,
            "asset_count": usage["asset_count"] + 1,
            "original_upload_bytes": usage["original_upload_bytes"] + incoming,
            "original_upload_remaining_bytes": (
                usage["original_upload_remaining_bytes"] - incoming
            ),
        }
        return asset, usage
