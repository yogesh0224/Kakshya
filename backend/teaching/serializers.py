from rest_framework import serializers

from .models import (
    AnnotationDocument,
    ClassMemory,
    LiveComment,
    LiveParticipantState,
    TeachingMoment,
    TeachingSession,
    WhiteboardSheet,
)


class TeachingSessionSerializer(serializers.ModelSerializer):
    classroom_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = TeachingSession
        fields = [
            "id",
            "classroom_id",
            "mode",
            "status",
            "current_stage",
            "revision",
            "started_at",
            "ended_at",
        ]
        read_only_fields = [
            "id",
            "classroom_id",
            "status",
            "current_stage",
            "revision",
            "started_at",
            "ended_at",
        ]


class WhiteboardSerializer(serializers.ModelSerializer):
    class Meta:
        model = WhiteboardSheet
        fields = ["id", "client_key", "name", "position", "created_at"]
        read_only_fields = ["id", "position", "created_at"]


class TeachingMomentSerializer(serializers.ModelSerializer):
    resource_id = serializers.UUIDField(read_only=True)
    whiteboard_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = TeachingMoment
        fields = [
            "id",
            "sequence",
            "client_key",
            "kind",
            "resource_id",
            "resource_position",
            "whiteboard_id",
            "created_at",
        ]


class AnnotationDocumentSerializer(serializers.ModelSerializer):
    resource_id = serializers.UUIDField(read_only=True)
    whiteboard_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = AnnotationDocument
        fields = [
            "id",
            "target_kind",
            "target_key",
            "resource_id",
            "resource_position",
            "whiteboard_id",
            "strokes",
            "updated_at",
        ]


class ClassMemorySerializer(serializers.ModelSerializer):
    session_id = serializers.UUIDField(read_only=True)
    classroom_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = ClassMemory
        fields = [
            "id",
            "session_id",
            "classroom_id",
            "title",
            "snapshot",
            "created_at",
        ]

class LiveParticipantStateSerializer(serializers.ModelSerializer):
    user_id = serializers.UUIDField(read_only=True)
    name = serializers.CharField(source="user.display_name", read_only=True)
    username = serializers.CharField(source="user.username", read_only=True)

    class Meta:
        model = LiveParticipantState
        fields = [
            "user_id",
            "name",
            "username",
            "role",
            "speaking_allowed",
            "hand_raised",
            "joined_at",
            "last_seen_at",
            "left_at",
        ]
        read_only_fields = fields


class LiveCommentSerializer(serializers.ModelSerializer):
    author_id = serializers.UUIDField(read_only=True)
    author_name = serializers.CharField(source="author.display_name", read_only=True)
    author_username = serializers.CharField(source="author.username", read_only=True)
    resolved_by_id = serializers.UUIDField(read_only=True)

    class Meta:
        model = LiveComment
        fields = [
            "id",
            "kind",
            "body",
            "author_id",
            "author_name",
            "author_username",
            "resolved_at",
            "resolved_by_id",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "author_id",
            "author_name",
            "author_username",
            "resolved_at",
            "resolved_by_id",
            "created_at",
        ]

