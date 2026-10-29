from .models import AdminAuditEvent


def record_admin_action(*, actor, action, target_type, target_id="", summary, metadata=None):
    if not actor or not actor.is_authenticated or not actor.is_staff:
        return None

    return AdminAuditEvent.objects.create(
        actor=actor,
        action=str(action)[:80],
        target_type=str(target_type)[:80],
        target_id=str(target_id or "")[:120],
        summary=str(summary)[:255],
        metadata=metadata or {},
    )
