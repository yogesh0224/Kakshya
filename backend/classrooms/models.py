import uuid
from pathlib import Path

from django.conf import settings
from django.db import models
from django.utils import timezone


def generate_class_code():
    return uuid.uuid4().hex[:8].upper()


def resource_asset_upload_to(instance, filename):
    suffix = Path(filename or "").suffix.lower()[:16]
    return f"resource-assets/{instance.uploaded_by_id}/{uuid.uuid4().hex}{suffix}"


class Organization(models.Model):
    """School or institute. Independent teacher classrooms need no organization."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=180)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_organizations",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name", "created_at"]


class OrganizationMembership(models.Model):
    class Role(models.TextChoices):
        OWNER = "owner", "Owner"
        COORDINATOR = "coordinator", "Coordinator"
        TEACHER = "teacher", "Teacher"
        STUDENT = "student", "Student"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="memberships",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name="organization_memberships",
    )
    role = models.CharField(max_length=16, choices=Role.choices)
    is_active = models.BooleanField(default=True)
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "user"], name="uniq_org_user_membership",
            ),
        ]
        ordering = ["joined_at"]


class Classroom(models.Model):
    class OperationalStatus(models.TextChoices):
        ACTIVE = "active", "Active"
        SUSPENDED = "suspended", "Suspended"
        ARCHIVED = "archived", "Archived"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=180)
    subject = models.CharField(max_length=180, blank=True)
    institution = models.CharField(max_length=180, blank=True)
    organization = models.ForeignKey(
        'Organization', null=True, blank=True, on_delete=models.PROTECT,
        related_name='classrooms',
    )
    schedule_days = models.CharField(max_length=120, blank=True)
    schedule_time = models.CharField(max_length=120, blank=True)
    class_code = models.CharField(max_length=12, unique=True, default=generate_class_code, db_index=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_classrooms",
    )
    operational_status = models.CharField(
        max_length=16,
        choices=OperationalStatus.choices,
        default=OperationalStatus.ACTIVE,
        db_index=True,
    )
    moderation_reason = models.TextField(blank=True)
    moderated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="moderated_classrooms",
    )
    moderated_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return self.name


class ClassMembership(models.Model):
    class Role(models.TextChoices):
        TEACHER = "teacher", "Teacher"
        STUDENT = "student", "Student"

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        PENDING = "pending", "Pending"
        PAUSED = "paused", "Paused"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    classroom = models.ForeignKey(
        Classroom,
        on_delete=models.CASCADE,
        related_name="memberships",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="class_memberships",
    )
    role = models.CharField(max_length=16, choices=Role.choices)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.ACTIVE)
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["classroom", "user"],
                name="uniq_classroom_user_membership",
            ),
        ]
        ordering = ["joined_at"]


class ClassJoinRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        DECLINED = "declined", "Declined"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    classroom = models.ForeignKey(
        Classroom,
        on_delete=models.CASCADE,
        related_name="join_requests",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="class_join_requests",
    )
    method = models.CharField(max_length=40, default="Class code")
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    requested_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="class_join_requests_resolved",
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["classroom", "user"],
                name="uniq_classroom_user_join_request",
            ),
        ]
        ordering = ["requested_at"]


class ResourceAsset(models.Model):
    class Kind(models.TextChoices):
        PDF = "pdf", "PDF"
        PPTX = "pptx", "PowerPoint"
        IMAGE = "image", "Image"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="resource_assets",
    )
    original_name = models.CharField(max_length=255)
    kind = models.CharField(max_length=16, choices=Kind.choices)
    file = models.FileField(upload_to=resource_asset_upload_to, max_length=500)
    size_bytes = models.BigIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class Resource(models.Model):
    class Kind(models.TextChoices):
        PDF = "pdf", "PDF"
        PPTX = "pptx", "PowerPoint"
        IMAGE = "image", "Image"
        LINK = "link", "Link"

    class Visibility(models.TextChoices):
        CLASS_VISIBLE = "class-visible", "Class visible"
        PRESENT_ONLY = "present-only", "Present only"
        TEACHER_PRIVATE = "teacher-private", "Teacher private"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    classroom = models.ForeignKey(
        Classroom,
        on_delete=models.CASCADE,
        related_name="resources",
    )
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="uploaded_resources",
    )
    name = models.CharField(max_length=255)
    kind = models.CharField(max_length=16, choices=Kind.choices)
    visibility = models.CharField(
        max_length=24,
        choices=Visibility.choices,
        default=Visibility.CLASS_VISIBLE,
    )
    storage_key = models.CharField(max_length=500, blank=True)
    asset = models.ForeignKey(
        ResourceAsset,
        on_delete=models.PROTECT,
        related_name="class_resources",
        null=True,
        blank=True,
    )
    source_url = models.URLField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    # Timestamp of the most recent transition into student-visible sharing.
    # An old private upload must not look like a newly shared resource.
    shared_at = models.DateTimeField(null=True, blank=True, db_index=True, editable=False)

    def save(self, *args, **kwargs):
        if self.visibility == self.Visibility.CLASS_VISIBLE:
            already_visible = (
                not self._state.adding
                and type(self).objects.filter(
                    pk=self.pk, visibility=self.Visibility.CLASS_VISIBLE,
                ).exists()
            )
            if not already_visible:
                self.shared_at = timezone.now()
                if kwargs.get("update_fields") is not None:
                    kwargs["update_fields"] = set(kwargs["update_fields"]) | {"shared_at"}
        return super().save(*args, **kwargs)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["classroom", "asset"],
                condition=models.Q(asset__isnull=False),
                name="uniq_classroom_resource_asset",
            ),
        ]
        ordering = ["created_at"]


class ClassAnnouncement(models.Model):
    """Immutable post visible to active classroom members; never browser-only."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    classroom = models.ForeignKey(
        Classroom, on_delete=models.CASCADE, related_name="announcements",
    )
    posted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="posted_class_announcements",
    )
    text = models.CharField(max_length=280)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"{self.classroom_id}: {self.text[:32]}"


class ClassNotificationRead(models.Model):
    """Read state keyed by stable, permission-checked classroom event IDs."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name="class_notification_reads",
    )
    event_id = models.CharField(max_length=160)
    read_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user", "event_id"],
                name="uniq_user_class_notification_event",
            ),
        ]
