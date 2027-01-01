from rest_framework import serializers

from .models import (
    AnnotationDocument,
    ClassMemory,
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
        fields = [
            "id", "client_key", "name", "position",
            "background_style", "background_revision", "created_at",
        ]
        read_only_fields = [
            "id", "position", "background_style", "background_revision", "created_at",
        ]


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
            "strokes_snapshot",
            "viewport_snapshots",
            "background_style_snapshot",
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
            "revision",
            "updated_at",
        ]


class ClassMemorySerializer(serializers.ModelSerializer):
    def to_representation(self, instance):
        data = super().to_representation(instance)
        if instance.expires_at:
            data["expires_at"] = serializers.DateTimeField().to_representation(instance.expires_at)
        return data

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
