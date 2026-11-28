"""Restricted smartboard checkpoint API — no personal account session."""
from django.core.exceptions import ValidationError as DjangoValidationError
from django.shortcuts import get_object_or_404
from rest_framework import status

from .board_memory import (
    BoardCheckpointBaseMismatch, BoardRevisionConflict, checkpoint_board_memory,
    finish_board_memory, read_board_memory,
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
            if "delta" in request.data:
                delta = request.data.get("delta")
                if set(request.data) != {"delta"} or not isinstance(delta, dict):
                    raise DjangoValidationError("Invalid incremental checkpoint envelope.")
                result = checkpoint_board_memory(
                    shift_id=shift_id, board=_board_session(request),
                    payload=None, expected_revision=delta.get("expected_revision"),
                    delta=delta,
                )
            else:
                result = checkpoint_board_memory(
                    shift_id=shift_id, board=_board_session(request),
                    payload=request.data.get("snapshot"),
                    expected_revision=request.data.get("expected_revision"),
                    request_base=request.data.get("request_base") is True,
                )
        except BoardCheckpointBaseMismatch:
            return no_store_response({
                "code": "checkpoint_base_mismatch",
                "detail": "The saved checkpoint base could not be verified. Verify the lesson before retrying a full save.",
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
            if "delta" in request.data:
                raise DjangoValidationError("Finishing a lesson requires a full checkpoint.")
            result = finish_board_memory(
                shift_id=shift_id, board=_board_session(request),
                payload=request.data.get("snapshot"),
                expected_revision=request.data.get("expected_revision"),
            )
        except BoardRevisionConflict as exc:
            return no_store_response({
                "code": "stale_board_memory_revision",
                "detail": "A newer checkpoint exists; the board was not handed over.",
                "current_revision": exc.revision,
            }, status.HTTP_409_CONFLICT)
        except DjangoValidationError as exc:
            return _error(exc)
        return no_store_response(result, status.HTTP_201_CREATED)
