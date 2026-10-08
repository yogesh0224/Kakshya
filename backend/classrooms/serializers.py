from rest_framework import serializers

from authenticate.models import User
from .models import Classroom, ClassMembership, Resource


class ClassroomSerializer(serializers.ModelSerializer):
    class Meta:
        model = Classroom
        fields = ["id", "name", "subject", "class_code", "created_at"]
        read_only_fields = ["id", "class_code", "created_at"]


class MembershipSerializer(serializers.ModelSerializer):
    user_id = serializers.UUIDField(source="user.id", read_only=True)
    name = serializers.CharField(source="user.display_name", read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)

    class Meta:
        model = ClassMembership
        fields = ["id", "user_id", "name", "email", "role", "status", "joined_at"]


class AddMembershipSerializer(serializers.Serializer):
    email = serializers.EmailField()
    role = serializers.ChoiceField(
        choices=ClassMembership.Role.choices,
        default=ClassMembership.Role.STUDENT,
    )

    def validate_email(self, value):
        if not User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("No Kakshya account exists for this email.")
        return value.lower()


class ResourceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Resource
        fields = [
            "id",
            "name",
            "kind",
            "visibility",
            "storage_key",
            "source_url",
            "created_at",
        ]
        read_only_fields = ["id", "created_at"]
