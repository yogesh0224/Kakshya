"""Restricted smartboard checkpoint API — no personal account session."""
from django.core.exceptions import ValidationError as DjangoValidationError
from django.shortcuts import get_object_or_404
from rest_framework import status

from .board_memory import (
    BoardRevisionConflict, BoardSessionConflict, checkpoint_board_memory,
    finish_board_memory, read_board_memory, confirm_board_finish,
)
from .lobby_views import ClassOnlyAPIView, no_store_response
from .teaching_views import _board_session


def _error(error):
    messages = getattr(error, "messages", [str(error)])
    return no_store_response({"detail": "; ".join(messages)}, status.HTTP_400_BAD_REQUEST)


class BoardMemoryView(ClassOnlyAPIView):
    def get(self, request, shift_id):
        return no_store_response(read_board_memory(
            shift_id=shift_id, board=_board_session(request),
        ))

    def post(self, request, shift_id):
        try:
            result = checkpoint_board_memory(
                shift_id=shift_id, board=_board_session(request),
                payload=request.data.get("snapshot"),
                expected_revision=request.data.get("expected_revision"),
                expected_session_id=request.data.get("expected_session_id"),
            )
        except BoardSessionConflict:
            return no_store_response({
                "code": "stale_board_memory_session",
                "detail": "This save belongs to a different teaching turn. Nothing was changed. Do not retry into the current lesson.",
            }, status.HTTP_409_CONFLICT)
        except BoardRevisionConflict as exc:
            return no_store_response({
                "code": "stale_board_memory_revision",
                "detail": "The board has a newer saved revision. Refresh safely before retrying.",
                "current_revision": exc.revision,
            }, status.HTTP_409_CONFLICT)
        except DjangoValidationError as exc:
            return _error(exc)
        return no_store_response(result)


class BoardMemoryFinishView(ClassOnlyAPIView):
    def post(self, request, shift_id):
        try:
            result = finish_board_memory(
                shift_id=shift_id, board=_board_session(request),
                payload=request.data.get("snapshot"),
                expected_revision=request.data.get("expected_revision"),
                expected_session_id=request.data.get("expected_session_id"),
            )
        except BoardSessionConflict:
            return no_store_response({
                "code": "stale_board_memory_session",
                "detail": "This save belongs to a different teaching turn. Nothing was changed. Do not retry into the current lesson.",
            }, status.HTTP_409_CONFLICT)
        except BoardRevisionConflict as exc:
            return no_store_response({
                "code": "stale_board_memory_revision",
                "detail": "A newer checkpoint exists; the board was not handed over.",
                "current_revision": exc.revision,
            }, status.HTTP_409_CONFLICT)
        except DjangoValidationError as exc:
            return _error(exc)
        return no_store_response(result, status.HTTP_201_CREATED)


class BoardMemoryFinishStatusView(ClassOnlyAPIView):
    def post(self, request, shift_id):
        # A marker is only a correlation reference, not authorization.
        # Do not accept or resend a snapshot on this read-only path.
        try:
            result = confirm_board_finish(
                shift_id=shift_id, board=_board_session(request),
                session_id=request.data.get("session_id"),
                base_revision=request.data.get("base_revision"),
                attempt_id=request.data.get("finish_attempt_id"),
            )
        except DjangoValidationError as exc:
            return _error(exc)
        return no_store_response(result)
