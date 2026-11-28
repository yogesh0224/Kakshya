"""Routine roster removal must preserve the last path to finish a lesson.

Call under the institution row lock shared by native board PIN claims.
Do not acquire shift or session locks from this guard: the claim/checkpoint
paths acquire those before the institution. Emergency account suspension
is deliberately separate and can revoke access immediately.
"""
from teaching.models import TeachingSession


def unfinished_board_turn_exists(*, organization, teacher, classroom=None):
    sessions = TeachingSession.objects.filter(
        classroom__organization=organization, started_by=teacher,
        status=TeachingSession.Status.ACTIVE, current_stage__has_key="board_turn",
    )
    if classroom is not None:
        sessions = sessions.filter(classroom=classroom)
    return sessions.exists()


UNFINISHED_BOARD_LESSON = {
    "code": "unfinished_board_lesson",
    "detail": "Save or recover the unfinished board lesson before removing this teacher. "
              "For an urgent security incident, contact platform staff for account suspension.",
}
