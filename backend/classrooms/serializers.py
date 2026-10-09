from rest_framework import serializers

from authenticate.models import User
from .models import Classroom, ClassJoinRequest, ClassMembership, Resource


class ClassroomSerializer(serializers.ModelSerializer):
    membership_role = serializers.SerializerMethodField()
    is_creator = serializers.SerializerMethodField()
    teacher_name = serializers.CharField(source="created_by.display_name", read_only=True)
    student_count = serializers.SerializerMethodField()

    class Meta:
        model = Classroom
        fields = [
            "id",
            "name",
            "subject",
            "institution",
            "schedule_days",
            "schedule_time",
            "class_code",
            "membership_role",
            "is_creator",
            "teacher_name",
            "student_count",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "class_code",
            "membership_role",
            "is_creator",
            "teacher_name",
            "student_count",
            "created_at",
        ]

    def get_membership_role(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return None
        membership = obj.memberships.filter(
            user=request.user,
            status=ClassMembership.Status.ACTIVE,
        ).only("role").first()
        return membership.role if membership else None

    def get_is_creator(self, obj):
        request = self.context.get("request")
        return bool(
            request
            and request.user.is_authenticated
            and obj.created_by_id == request.user.id
        )

    def get_student_count(self, obj):
        return obj.memberships.filter(
            role=ClassMembership.Role.STUDENT,
            status=ClassMembership.Status.ACTIVE,
        ).count()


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


class JoinRequestSerializer(serializers.ModelSerializer):
    user_id = serializers.UUIDField(source="user.id", read_only=True)
    name = serializers.CharField(source="user.display_name", read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)

    class Meta:
        model = ClassJoinRequest
        fields = [
            "id",
            "user_id",
            "name",
            "email",
            "method",
            "status",
            "requested_at",
        ]
        read_only_fields = ["id", "user_id", "name", "email", "status", "requested_at"]


class ResourceSerializer(serializers.ModelSerializer):
    classroom_id = serializers.UUIDField(source="classroom.id", read_only=True)

    class Meta:
        model = Resource
        fields = [
            "id",
            "classroom_id",
            "name",
            "kind",
            "visibility",
            "storage_key",
            "source_url",
            "created_at",
        ]
        read_only_fields = ["id", "classroom_id", "created_at"]

    def validate(self, attrs):
        kind = attrs.get("kind", getattr(self.instance, "kind", None))
        source_url = attrs.get("source_url", getattr(self.instance, "source_url", ""))
        storage_key = attrs.get("storage_key", getattr(self.instance, "storage_key", ""))

        if kind == Resource.Kind.LINK and not source_url:
            raise serializers.ValidationError(
                {"source_url": "A link resource requires a URL."}
            )

        storage_is_being_defined = (
            self.instance is None or "kind" in attrs or "storage_key" in attrs
        )
        if kind != Resource.Kind.LINK and storage_is_being_defined and not storage_key:
            raise serializers.ValidationError(
                {"storage_key": "A file resource requires persisted storage."}
            )

        return attrs
