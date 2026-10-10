import uuid

from django.conf import settings
from django.db import models

from classrooms.models import Classroom, Resource


class TeachingSession(models.Model):
    class Mode(models.TextChoices):
        CLASSROOM = "classroom", "In classroom"
        ONLINE = "online", "Online"
        HYBRID = "hybrid", "Hybrid"

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        ENDED = "ended", "Ended"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    classroom = models.ForeignKey(
        Classroom,
        on_delete=models.PROTECT,
        related_name="teaching_sessions",
    )
    started_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="teaching_sessions_started",
    )
    mode = models.CharField(max_length=16, choices=Mode.choices)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.ACTIVE)
    current_stage = models.JSONField(default=dict, blank=True)
    revision = models.PositiveBigIntegerField(default=0)
    started_at = models.DateTimeField(auto_now_add=True)
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-started_at"]


class WhiteboardSheet(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        TeachingSession,
        on_delete=models.CASCADE,
        related_name="whiteboards",
    )
    name = models.CharField(max_length=120)
    client_key = models.CharField(max_length=120, blank=True)
    position = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["position"]
        constraints = [
            models.UniqueConstraint(
                fields=["session", "position"],
                name="uniq_whiteboard_position_per_session",
            ),
            models.UniqueConstraint(
                fields=["session", "client_key"],
                condition=~models.Q(client_key=""),
                name="uniq_whiteboard_client_key_per_session",
            ),
        ]


class TeachingMoment(models.Model):
    class Kind(models.TextChoices):
        RESOURCE = "resource", "Resource"
        WHITEBOARD = "whiteboard", "Whiteboard"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        TeachingSession,
        on_delete=models.CASCADE,
        related_name="moments",
    )
    sequence = models.PositiveIntegerField()
    client_key = models.CharField(max_length=160, blank=True)
    kind = models.CharField(max_length=16, choices=Kind.choices)
    resource = models.ForeignKey(
        Resource,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="teaching_moments",
    )
    resource_position = models.PositiveIntegerField(null=True, blank=True)
    whiteboard = models.ForeignKey(
        WhiteboardSheet,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="teaching_moments",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["sequence"]
        constraints = [
            models.UniqueConstraint(
                fields=["session", "sequence"],
                name="uniq_teaching_moment_sequence",
            ),
            models.UniqueConstraint(
                fields=["session", "client_key"],
                condition=~models.Q(client_key=""),
                name="uniq_teaching_moment_client_key_per_session",
            ),
        ]


class AnnotationDocument(models.Model):
    class TargetKind(models.TextChoices):
        RESOURCE = "resource", "Resource"
        WHITEBOARD = "whiteboard", "Whiteboard"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        TeachingSession,
        on_delete=models.CASCADE,
        related_name="annotation_documents",
    )
    target_kind = models.CharField(max_length=16, choices=TargetKind.choices)
    target_key = models.CharField(max_length=255)
    resource = models.ForeignKey(
        Resource,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="annotation_documents",
    )
    resource_position = models.PositiveIntegerField(null=True, blank=True)
    whiteboard = models.ForeignKey(
        WhiteboardSheet,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="annotation_documents",
    )
    strokes = models.JSONField(default=list, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["session", "target_key"],
                name="uniq_annotation_target_per_session",
            ),
        ]


class ClassMemory(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.OneToOneField(
        TeachingSession,
        on_delete=models.PROTECT,
        related_name="class_memory",
    )
    classroom = models.ForeignKey(
        Classroom,
        on_delete=models.PROTECT,
        related_name="class_memories",
    )
    committed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="committed_class_memories",
    )
    title = models.CharField(max_length=255)
    snapshot = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

class LiveParticipantState(models.Model):
    class Role(models.TextChoices):
        TEACHER = "teacher", "Teacher"
        STUDENT = "student", "Student"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        TeachingSession,
        on_delete=models.CASCADE,
        related_name="live_participants",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="live_teaching_states",
    )
    role = models.CharField(max_length=16, choices=Role.choices)
    speaking_allowed = models.BooleanField(default=False)
    hand_raised = models.BooleanField(default=False)
    joined_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(auto_now=True)
    left_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["role", "joined_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["session", "user"],
                name="uniq_live_participant_per_session",
            )
        ]


class LiveComment(models.Model):
    class Kind(models.TextChoices):
        COMMENT = "comment", "Comment"
        QUESTION = "question", "Question"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    session = models.ForeignKey(
        TeachingSession,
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
    resolved_at = models.DateTimeField(null=True, blank=True)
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

