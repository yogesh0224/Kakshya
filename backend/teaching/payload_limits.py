"""Bound untrusted personal teaching JSON before writing it to PostgreSQL.

These limits are intentionally higher than ordinary classroom interactions and
do not rewrite existing Class Memory or relax the separate board checkpoint
validator. Keep board-specific snapshot budgets in classroom_access.board_memory.
"""
import json

from django.core.exceptions import ValidationError


MAX_PERSONAL_STAGE_BYTES = 1_500_000
MAX_PERSONAL_ANNOTATION_BYTES = 500_000
MAX_PERSONAL_STROKES = 1_600
MAX_PERSONAL_POINTS_PER_STROKE = 5_000

# Apply write-count limits under a TeachingSession row lock in services.
# Board checkpoints have stricter limits (20 boards / 400 visits / 160 pages).
MAX_WHITEBOARDS_PER_SESSION = 100
MAX_MOMENTS_PER_SESSION = 1_000
MAX_ANNOTATION_TARGETS_PER_SESSION = 400


def _json_size(value, *, limit, label):
    try:
        size = len(json.dumps(
            value, ensure_ascii=False, allow_nan=False, separators=(",", ":"),
        ).encode("utf-8"))
    except (TypeError, ValueError, OverflowError, RecursionError):
        raise ValidationError(f"{label} contains invalid JSON data.") from None
    if size > limit:
        raise ValidationError(f"{label} exceeds the {limit:,}-byte limit.")


def validate_personal_stage(stage):
    if not isinstance(stage, dict):
        raise ValidationError("Teaching stage must be an object.")
    _json_size(stage, limit=MAX_PERSONAL_STAGE_BYTES, label="Teaching stage")


def validate_personal_strokes(strokes):
    if not isinstance(strokes, list) or len(strokes) > MAX_PERSONAL_STROKES:
        raise ValidationError("Annotations must contain at most 1,600 strokes.")
    for stroke in strokes:
        if not isinstance(stroke, dict) or not isinstance(stroke.get("points"), list):
            raise ValidationError("Each annotation stroke must contain a points array.")
        if len(stroke["points"]) > MAX_PERSONAL_POINTS_PER_STROKE:
            raise ValidationError("An annotation stroke has too many points.")
    _json_size(
        strokes, limit=MAX_PERSONAL_ANNOTATION_BYTES, label="Annotations",
    )
