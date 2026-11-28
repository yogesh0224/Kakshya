from pathlib import Path

from django.conf import settings
from rest_framework import serializers

from authenticate.models import User
from authenticate.access import has_teaching_entitlement
from operations.models import InstitutionMembership
from .access import institution_role_allows_class_role
from .file_safety import validate_uploaded_asset
from .external_links import safe_external_http_url
from .memory_references import resource_in_committed_snapshot
from .models import Classroom, ClassJoinRequest, ClassMembership, Resource, ResourceAsset


class UUIDPrimaryKeyRelatedField(serializers.PrimaryKeyRelatedField):
    def to_representation(self, value):
        return str(value.pk)


class ClassroomSerializer(serializers.ModelSerializer):
    membership_role = serializers.SerializerMethodField()
    is_creator = serializers.SerializerMethodField()
    teacher_name = serializers.SerializerMethodField()
    organization_id = serializers.UUIDField(read_only=True)
    organization_name = serializers.CharField(source="organization.name", read_only=True, default="")
    student_count = serializers.SerializerMethodField()

    class Meta:
        model = Classroom
        fields = [
            "id",
            "name",
            "subject",
            "institution",
            "organization_id",
            "organization_name",
            "schedule_days",
            "schedule_time",
            "class_code",
            "operational_status",
            "membership_role",
            "is_creator",
            "teacher_name",
            "student_count",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "organization_id",
            "organization_name",
            "class_code",
            "operational_status",
            "membership_role",
            "is_creator",
            "teacher_name",
            "student_count",
            "created_at",
        ]

    def get_teacher_name(self, obj):
        if not obj.organization_id:
            return obj.created_by.display_name or obj.created_by.username
        # The list endpoint supplies authorization-filtered names in bulk.
        # Detail and create responses retain their independent lookup path.
        if "institution_teacher_names" in self.context:
            return self.context["institution_teacher_names"].get(
                obj.id, "Teacher not assigned",
            )
        assigned = list(obj.memberships.filter(
            role=ClassMembership.Role.TEACHER,
            status=ClassMembership.Status.ACTIVE,
        ).select_related("user"))
        org_roles = dict(InstitutionMembership.objects.filter(
            institution_id=obj.organization_id,
            user_id__in=[item.user_id for item in assigned],
            active=True,
        ).values_list("user_id", "role"))
        names = [
            item.user.display_name or item.user.username for item in assigned
            if institution_role_allows_class_role(org_roles.get(item.user_id), item.role)
            and has_teaching_entitlement(item.user)
        ]
        return ", ".join(names) if names else "Teacher not assigned"

    def get_membership_role(self, obj):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return None
        if hasattr(obj, "_current_membership_role"):
            return obj._current_membership_role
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
        if hasattr(obj, "_active_student_count"):
            return obj._active_student_count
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


class ResourceAssetSerializer(serializers.ModelSerializer):
    classes = serializers.SerializerMethodField()
    class_ids = serializers.SerializerMethodField()
    class_links = serializers.SerializerMethodField()
    file = serializers.FileField(write_only=True)

    class Meta:
        model = ResourceAsset
        fields = [
            "id",
            "original_name",
            "kind",
            "size_bytes",
            "classes",
            "class_ids",
            "class_links",
            "file",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "original_name",
            "kind",
            "size_bytes",
            "classes",
            "class_ids",
            "class_links",
            "created_at",
        ]

    def validate_file(self, value):
        suffix = Path(value.name or "").suffix.lower()
        kind_by_suffix = {
            ".pdf": ResourceAsset.Kind.PDF,
            ".pptx": ResourceAsset.Kind.PPTX,
            ".png": ResourceAsset.Kind.IMAGE,
            ".jpg": ResourceAsset.Kind.IMAGE,
            ".jpeg": ResourceAsset.Kind.IMAGE,
            ".webp": ResourceAsset.Kind.IMAGE,
        }
        if suffix not in kind_by_suffix:
            raise serializers.ValidationError(
                "Upload a PDF, .pptx PowerPoint, PNG, JPG, or WebP file. Legacy .ppt files are not supported for in-app preview."
            )
        if value.size <= 0:
            raise serializers.ValidationError("The uploaded file is empty.")
        if value.size > settings.KAKSHYA_MAX_UPLOAD_BYTES:
            limit_mb = max(settings.KAKSHYA_MAX_UPLOAD_BYTES // (1024 * 1024), 1)
            raise serializers.ValidationError(
                f"Files must be {limit_mb} MB or smaller."
            )

        try:
            validate_uploaded_asset(value, suffix)
        except ValueError as exc:
            raise serializers.ValidationError(str(exc)) from exc

        value.kakshya_kind = kind_by_suffix[suffix]
        return value

    def create(self, validated_data):
        upload = validated_data["file"]
        validated_data["original_name"] = Path(upload.name).name[:255]
        validated_data["kind"] = upload.kakshya_kind
        validated_data["size_bytes"] = upload.size
        return super().create(validated_data)

    def _classroom_links(self, obj):
        # These are school/class identifiers, not harmless upload metadata.
        # The listing endpoint prefetches ONLY the associations for which the
        # authenticated uploader still has an active teaching assignment.
        # Do not fall back to obj.class_resources.all(): that would disclose
        # revoked classrooms on unprefetched serializer code paths.
        if not hasattr(obj, "_library_class_links"):
            obj._library_class_links = [
                {
                    "class_id": str(item.classroom_id),
                    "resource_id": str(item.id),
                    "class_name": item.classroom.name,
                    "visibility": item.visibility,
                }
                for item in getattr(obj, "_authorized_class_links", ())
                if item.uploaded_by_id == obj.uploaded_by_id
            ]
        return obj._library_class_links

    def get_classes(self, obj):
        return list(dict.fromkeys(link["class_name"] for link in self._classroom_links(obj)))

    def get_class_ids(self, obj):
        return list(dict.fromkeys(link["class_id"] for link in self._classroom_links(obj)))

    def get_class_links(self, obj):
        # Resource IDs let the owning teacher explicitly detach an unused
        # class association. We never expose another uploader's resource ID.
        return self._classroom_links(obj)


class ResourceSerializer(serializers.ModelSerializer):
    classroom_id = serializers.UUIDField(source="classroom.id", read_only=True)
    # Identity is needed to reject stale or cross-account browser material.
    uploaded_by_id = serializers.UUIDField(read_only=True)
    asset_id = UUIDPrimaryKeyRelatedField(
        source="asset",
        queryset=ResourceAsset.objects.all(),
        required=False,
        allow_null=True,
    )
    storage_key = serializers.SerializerMethodField()
    size_bytes = serializers.IntegerField(source="asset.size_bytes", read_only=True)
    download_url = serializers.SerializerMethodField()

    class Meta:
        model = Resource
        fields = [
            "id",
            "classroom_id",
            "uploaded_by_id",
            "name",
            "kind",
            "visibility",
            "asset_id",
            "storage_key",
            "source_url",
            "size_bytes",
            "download_url",
            "created_at",
        ]
        read_only_fields = [
            "id",
            "classroom_id",
            "uploaded_by_id",
            "storage_key",
            "size_bytes",
            "download_url",
            "created_at",
        ]

    def to_representation(self, instance):
        output = super().to_representation(instance)
        if instance.kind == Resource.Kind.LINK:
            # Old rows may predate strict URL validation. Do not expose a
            # clickable script/data/credentialed destination from any API.
            output["source_url"] = safe_external_http_url(instance.source_url)
        return output

    def get_storage_key(self, obj):
        # Compatibility field only. Never serialize the underlying local
        # path or S3 object key: classroom file access is exclusively through
        # the permission-checked download_url/preview API endpoints.
        return ""

    def get_download_url(self, obj):
        if not obj.asset_id:
            return ""
        return f"/api/resources/{obj.id}/file/"

    def validate(self, attrs):
        request = self.context.get("request")
        kind = attrs.get("kind", getattr(self.instance, "kind", None))

        if self.instance:
            # A name/visibility change is safe and must not require reading
            # expensive saved ink. Material identity (file, URL, kind) is
            # immutable once any committed lesson refers to this resource,
            # even when the legacy snapshot has no TeachingMoment FK.
            asset_changed = "asset" in attrs and attrs["asset"] != self.instance.asset
            source_changed = (
                "source_url" in attrs and attrs["source_url"] != self.instance.source_url
            )
            kind_changed = "kind" in attrs and attrs["kind"] != self.instance.kind
            if asset_changed or source_changed or kind_changed:
                protected = self.instance.teaching_moments.filter(
                    session__class_memory__isnull=False,
                ).exists() or resource_in_committed_snapshot(self.instance)
                if protected:
                    errors = {}
                    if asset_changed:
                        errors["asset_id"] = (
                            "This file is part of Class Memory and cannot be replaced. "
                            "Create a new resource instead."
                        )
                    if source_changed:
                        errors["source_url"] = (
                            "This reference is part of Class Memory and cannot be replaced. "
                            "Create a new resource instead."
                        )
                    if kind_changed:
                        errors["kind"] = (
                            "This material is part of Class Memory and cannot change type. "
                            "Create a new resource instead."
                        )
                    raise serializers.ValidationError(errors)
        source_url = attrs.get("source_url", getattr(self.instance, "source_url", ""))
        asset = attrs.get("asset", getattr(self.instance, "asset", None))

        asset_was_supplied = "asset" in attrs
        if (
            asset
            and request
            and (self.instance is None or asset_was_supplied)
            and asset.uploaded_by_id != request.user.id
        ):
            raise serializers.ValidationError(
                {"asset_id": "You can only share files from your own library."}
            )

        if asset:
            attrs["kind"] = asset.kind
            kind = asset.kind

        if kind == Resource.Kind.LINK:
            if not source_url:
                raise serializers.ValidationError(
                    {"source_url": "A link resource requires a URL."}
                )
            # Never trust the Library form's URL validation: a teacher may
            # POST directly to this API. Forbid non-web schemes and misleading
            # user:password@host URLs, even if a generic URLField accepts them.
            if self.instance is None or "source_url" in attrs:
                if not safe_external_http_url(source_url):
                    raise serializers.ValidationError({
                        "source_url": "Use a valid HTTP(S) link without embedded credentials.",
                    })
            if asset:
                raise serializers.ValidationError(
                    {"asset_id": "Link resources cannot attach a file asset."}
                )
        elif self.instance is None and not asset:
            raise serializers.ValidationError(
                {"asset_id": "Choose a persisted file from My Library."}
            )

        return attrs
