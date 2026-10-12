import uuid

from django.conf import settings
from django.db import models


class LiveParticipant(models.Model):
    """Session-scoped presence and speaking permission.

    Keep role/joined_at/left_at from the original realtime migration
    so existing classroom participation data survives branch upgrades.
    """

    class Role(models.TextChoices):
        TEACHER = "teacher", "Teacher"
        STUDENT = "student", "Student"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        "teaching.TeachingSession",
        on_delete=models.CASCADE,
        related_name="live_participants",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="live_participations",
    )
    role = models.CharField(max_length=16, choices=Role.choices, default=Role.STUDENT)
    hand_raised = models.BooleanField(default=False)
    can_speak = models.BooleanField(default=False)
    joined_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(auto_now=True)
    left_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["session", "user"],
                name="uniq_live_participant_session_user",
            ),
        ]


class LiveComment(models.Model):
    class Kind(models.TextChoices):
        COMMENT = "comment", "Comment"
        QUESTION = "question", "Question"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        "teaching.TeachingSession",
        on_delete=models.CASCADE,
        related_name="live_comments",
    )
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="live_comments",
    )
    kind = models.CharField(max_length=16, choices=Kind.choices, default=Kind.COMMENT)
    body = models.CharField(max_length=1500)
    answered_at = models.DateTimeField(null=True, blank=True)
    # Preserve historical resolution attribution from the older realtime branch.
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="resolved_live_comments",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at"]
        indexes = [
            models.Index(fields=["session", "created_at"], name="live_comment_by_session"),
        ]
