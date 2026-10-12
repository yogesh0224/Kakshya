"""LiveKit credentials and room permissions. Never expose signing keys to clients."""

import asyncio
from datetime import timedelta
from urllib.parse import urlsplit

from django.conf import settings


def media_config():
    from os import environ

    return {
        "url": environ.get("LIVEKIT_URL", "").strip(),
        "key": environ.get("LIVEKIT_API_KEY", "").strip(),
        "secret": environ.get("LIVEKIT_API_SECRET", "").strip(),
    }


def media_configuration_problem():
    """Report safe, actionable local configuration errors, never credential values."""
    cfg = media_config()
    missing = [
        env_name for env_name, field in (
            ("LIVEKIT_URL", "url"),
            ("LIVEKIT_API_KEY", "key"),
            ("LIVEKIT_API_SECRET", "secret"),
        )
        if not cfg[field]
    ]
    if missing:
        return "Missing Django environment setting(s): " + ", ".join(missing) + "."

    try:
        parsed = urlsplit(cfg["url"])
        valid_host = bool(parsed.hostname)
        valid_port = parsed.port is None or parsed.port > 0
    except ValueError:
        valid_host, valid_port = False, False
        parsed = None

    if (
        not parsed or parsed.scheme not in ("wss", "ws")
        or not valid_host or not valid_port
        or parsed.username or parsed.password
    ):
        return "LIVEKIT_URL must be a valid wss:// endpoint (ws:// for local development)."
    return None


def media_available():
    # This only validates local setup. LiveKit verifies signed tokens when a room joins.
    return media_configuration_problem() is None


def media_http_url():
    url = media_config()["url"]
    return url.replace("wss://", "https://", 1).replace("ws://", "http://", 1)


def media_room(session):
    return "kakshya-session-" + str(session.id)


def participant_identity(user):
    return "user-" + str(user.pk)


def issue_media_token(session, user, *, is_teacher, may_speak):
    # Allow browser join/retry time and modest host clock drift. Token expiry
    # only governs the initial connection, not an established LiveKit room.
    from livekit import api

    cfg = media_config()
    if not all(cfg.values()):
        raise RuntimeError("LiveKit service is not configured.")

    sources = ["microphone", "screen_share"] if is_teacher else (["microphone"] if may_speak else None)
    grants = api.VideoGrants(
        room_join=True,
        room=media_room(session),
        can_subscribe=True,
        can_publish=bool(is_teacher or may_speak),
        can_publish_sources=sources,
        can_publish_data=False,
        room_admin=False,
    )
    return (
        api.AccessToken(cfg["key"], cfg["secret"])
        .with_identity(participant_identity(user))
        .with_name(user.display_name or user.username)
        .with_grants(grants)
        .with_ttl(timedelta(minutes=15))
        .to_jwt()
    )


async def _change_participant_permission(session, user, allowed):
    from livekit import api

    cfg = media_config()
    lk = api.LiveKitAPI(media_http_url(), cfg["key"], cfg["secret"])
    try:
        await lk.room.update_participant(
            api.UpdateParticipantRequest(
                room=media_room(session),
                identity=participant_identity(user),
                permission=api.ParticipantPermission(
                    can_subscribe=True,
                    can_publish=allowed,
                    can_publish_data=False,
                    can_publish_sources=["microphone"] if allowed else [],
                ),
            )
        )
    finally:
        await lk.aclose()


def change_participant_permission(session, user, allowed):
    return asyncio.run(_change_participant_permission(session, user, allowed))


async def _close_media_room(session):
    from livekit import api

    cfg = media_config()
    lk = api.LiveKitAPI(media_http_url(), cfg["key"], cfg["secret"])
    try:
        await lk.room.delete_room(api.DeleteRoomRequest(room=media_room(session)))
    finally:
        await lk.aclose()


def close_media_room(session):
    if media_available() and session.mode != session.Mode.CLASSROOM:
        try:
            asyncio.run(_close_media_room(session))
        except Exception:
            # Do not block Class Memory commit if conferencing infrastructure is offline.
            import logging

            logging.getLogger(__name__).exception("Could not close LiveKit room for session %s", session.pk)
