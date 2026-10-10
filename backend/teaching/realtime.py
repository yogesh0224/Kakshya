import datetime
import logging

from asgiref.sync import async_to_sync
from django.conf import settings
from livekit import api


logger = logging.getLogger(__name__)

TRACK_SOURCE_MICROPHONE = 2


def media_provider_configured():
    return (
        settings.KAKSHYA_MEDIA_PROVIDER == "livekit"
        and bool(settings.LIVEKIT_URL)
        and bool(settings.LIVEKIT_API_KEY)
        and bool(settings.LIVEKIT_API_SECRET)
    )


def media_room_name(session):
    return f"kakshya-{session.id}"


def media_participant_identity(user):
    return str(user.id)


def media_publish_sources(*, is_teacher, speaking_allowed):
    if is_teacher:
        return ["microphone", "screen_share"]
    if speaking_allowed:
        return ["microphone"]
    return None


def create_media_access_token(*, session, user, is_teacher, speaking_allowed):
    if not media_provider_configured():
        raise RuntimeError("Realtime media is not configured.")

    can_publish = bool(is_teacher or speaking_allowed)
    grants = api.VideoGrants(
        room_join=True,
        room=media_room_name(session),
        can_publish=can_publish,
        can_subscribe=True,
        can_publish_data=False,
        can_publish_sources=media_publish_sources(
            is_teacher=is_teacher,
            speaking_allowed=speaking_allowed,
        ),
    )
    token = (
        api.AccessToken(settings.LIVEKIT_API_KEY, settings.LIVEKIT_API_SECRET)
        .with_identity(media_participant_identity(user))
        .with_grants(grants)
        .with_ttl(
            datetime.timedelta(minutes=settings.KAKSHYA_MEDIA_TOKEN_TTL_MINUTES)
        )
        .to_jwt()
    )
    return {
        "provider": "livekit",
        "url": settings.LIVEKIT_URL,
        "room": media_room_name(session),
        "token": token,
        "identity": media_participant_identity(user),
        "can_publish_microphone": can_publish,
        "can_share_screen": bool(is_teacher),
        "camera_enabled": False,
    }


def student_participant_permission(allowed):
    return api.ParticipantPermission(
        can_subscribe=True,
        can_publish=bool(allowed),
        can_publish_data=False,
        can_publish_sources=[TRACK_SOURCE_MICROPHONE] if allowed else [],
    )


async def _update_livekit_student_permission(*, session, user, allowed):
    permission = student_participant_permission(allowed)
    async with api.LiveKitAPI(
        settings.LIVEKIT_URL,
        settings.LIVEKIT_API_KEY,
        settings.LIVEKIT_API_SECRET,
    ) as lkapi:
        await lkapi.room.update_participant(
            api.UpdateParticipantRequest(
                room=media_room_name(session),
                identity=media_participant_identity(user),
                permission=permission,
            )
        )


def sync_livekit_student_permission(*, session, user, allowed):
    if not media_provider_configured():
        return False

    try:
        async_to_sync(_update_livekit_student_permission)(
            session=session,
            user=user,
            allowed=allowed,
        )
        return True
    except Exception:
        logger.exception(
            "Could not synchronize LiveKit participant permission",
            extra={
                "teaching_session_id": str(session.id),
                "user_id": str(user.id),
                "speaking_allowed": bool(allowed),
            },
        )
        return False
