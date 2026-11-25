"""Ephemeral physical-board presence; never an authentication or teaching grant.

A room's valid pairing is persistent. Presence is only a freshness signal from
that same room-scoped HttpOnly cookie. Production uses the shared Redis cache;
unavailable cache must yield "unknown", never fabricated "online".
"""
from datetime import datetime, timezone as utc_timezone

from django.core.cache import cache
from django.core.exceptions import PermissionDenied
from django.utils import timezone

from .room_services import valid_room_session

ONLINE_WITHIN_SECONDS = 75
LAST_SEEN_CACHE_SECONDS = 7 * 24 * 60 * 60


def _key(session):
    # Session-specific: an old heartbeat cannot make a re-paired board appear online.
    # IDs/generation are not bearer tokens. Never use a client-submitted room ID.
    return f"kakshya:room-board-presence:v1:{session.pk}:{session.device_generation}"


def note_board_heartbeat(*, session, now=None):
    """Called only after room-cookie authorization and CSRF validation."""
    now = now or timezone.now()
    if not valid_room_session(session, now=now):
        raise PermissionDenied("Room board is not paired.")
    try:
        cache.set(_key(session), now.isoformat(), LAST_SEEN_CACHE_SECONDS)
    except Exception:
        # Cache outages must not interrupt a live lesson or expose false presence.
        return False
    return True


def room_presence(*, session, now=None):
    """Coordinator-only projection: online / offline / unknown / unpaired."""
    if session is None:
        return {"connection_status": "unpaired", "last_seen_at": None}
    now = now or timezone.now()
    if not valid_room_session(session, now=now):
        return {"connection_status": "unpaired", "last_seen_at": None}
    try:
        raw = cache.get(_key(session))
    except Exception:
        return {"connection_status": "unknown", "last_seen_at": None}
    if not isinstance(raw, str):
        return {"connection_status": "unknown", "last_seen_at": None}
    try:
        seen = datetime.fromisoformat(raw)
        if seen.tzinfo is None:
            return {"connection_status": "unknown", "last_seen_at": None}
        age = (now - seen.astimezone(utc_timezone.utc)).total_seconds()
    except (ValueError, TypeError, OverflowError):
        return {"connection_status": "unknown", "last_seen_at": None}
    if age < -30:
        return {"connection_status": "unknown", "last_seen_at": None}
    return {
        "connection_status": "online" if age <= ONLINE_WITHIN_SECONDS else "offline",
        "last_seen_at": seen,
    }
