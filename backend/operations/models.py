import uuid
from datetime import timedelta

from django.utils import timezone

from django.conf import settings
from django.db import models

from classrooms.models import Classroom


class SupportCase(models.Model):
    class Category(models.TextChoices):
        ACCOUNT = "account", "Account"
        CLASSROOM = "classroom", "Classroom"
        TEACHING = "teaching", "Teaching"
        RESOURCE = "resource", "Resource"
        OTHER = "other", "Other"

    class Status(models.TextChoices):
        OPEN = "open", "Open"
        IN_PROGRESS = "in_progress", "In progress"
        RESOLVED = "resolved", "Resolved"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="support_cases",
    )
    classroom = models.ForeignKey(
        Classroom,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="support_cases",
    )
    category = models.CharField(max_length=24, choices=Category.choices, default=Category.OTHER)
    subject = models.CharField(max_length=180)
    message = models.TextField()
    status = models.CharField(max_length=24, choices=Status.choices, default=Status.OPEN)
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assigned_support_cases",
    )
    resolution_note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.subject} ({self.status})"


class AdminAuditEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="admin_audit_events",
    )
    action = models.CharField(max_length=80, db_index=True)
    target_type = models.CharField(max_length=80, db_index=True)
    target_id = models.CharField(max_length=120, blank=True)
    summary = models.CharField(max_length=255)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.actor} · {self.action} · {self.target_type}"

class Institution(models.Model):
    teacher_absences = models.JSONField(default=dict, blank=True)
    class_timings = models.JSONField(default=list, blank=True)
    academic_revision = models.PositiveBigIntegerField(default=0)
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=180)
    code = models.CharField(max_length=40, unique=True, db_index=True)
    contact_email = models.EmailField(blank=True)
    # Existing institution records may have no phone; newly reviewed applicants supply it.
    contact_phone = models.CharField(max_length=16, blank=True, default="")
    active = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="institutions_created",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class InstitutionMembership(models.Model):
    class Role(models.TextChoices):
        OWNER = "owner", "Owner"
        COORDINATOR = "coordinator", "Coordinator"
        TEACHER = "teacher", "Teacher"
        STUDENT = "student", "Student"
        MANAGER = "manager", "Manager (legacy)"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    institution = models.ForeignKey(
        Institution,
        on_delete=models.CASCADE,
        related_name="memberships",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="institution_memberships",
    )
    role = models.CharField(max_length=16, choices=Role.choices, default=Role.TEACHER)
    active = models.BooleanField(default=True)
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["institution", "user"],
                name="uniq_institution_user_membership",
            ),
        ]
        ordering = ["joined_at"]

    def __str__(self):
        return f"{self.user} @ {self.institution}"


def institution_invite_expires_at():
    return timezone.now() + timedelta(days=14)


class InstitutionInvitation(models.Model):
    """An existing user explicitly accepts institution access in their own session."""
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        ACCEPTED = "accepted", "Accepted"
        DECLINED = "declined", "Declined"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    institution = models.ForeignKey(
        Institution, on_delete=models.CASCADE, related_name="invitations",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name="institution_invitations",
    )
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="issued_institution_invitations",
    )
    role = models.CharField(
        max_length=16, choices=[
            (InstitutionMembership.Role.COORDINATOR, "Coordinator"),
            (InstitutionMembership.Role.TEACHER, "Teacher"),
            (InstitutionMembership.Role.STUDENT, "Student"),
        ],
    )
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.PENDING,
    )
    # Only the address the owner actually provided, not the invitee's mutable
    # account email. Legacy offers have no trustworthy snapshot and stay blank.
    invited_email = models.EmailField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(default=institution_invite_expires_at)
    responded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["institution", "user"],
                name="uniq_org_existing_user_invitation",
            ),
        ]
        ordering = ["-created_at"]


class InstitutionAccessRequest(models.Model):
    """Unprivileged interest in institution access, pending human approval.

    A request is never itself a subscription, institution membership or proof
    of organizational ownership. Platform staff must review identity offline.
    """

    class Status(models.TextChoices):
        PENDING = "pending", "Pending review"
        APPROVED = "approved", "Approved"
        DECLINED = "declined", "Declined"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    requester = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="institution_access_requests",
    )
    institution_name = models.CharField(max_length=180)
    contact_email = models.EmailField()
    # Phone is mandatory for new applications at the API boundary. Older rows
    # remain valid to avoid fabricated contact numbers during migration.
    contact_phone = models.CharField(max_length=16, blank=True, default="")
    requested_teacher_seats = models.PositiveIntegerField(default=1)
    message = models.TextField(blank=True)
    status = models.CharField(
        max_length=16, choices=Status.choices, default=Status.PENDING,
    )
    institution = models.ForeignKey(
        Institution, on_delete=models.PROTECT, null=True, blank=True,
        related_name="onboarding_requests",
    )
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL,
        null=True, blank=True, related_name="reviewed_institution_access_requests",
    )
    review_note = models.CharField(max_length=500, blank=True)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["requester"],
                condition=models.Q(status="pending"),
                name="uniq_pending_institution_access_per_user",
            ),
        ]
        ordering = ["-created_at"]


class Subscription(models.Model):
    class Plan(models.TextChoices):
        PILOT = "pilot", "Pilot"
        TEACHER_MONTHLY = "teacher_monthly", "Teacher monthly"
        TEACHER_ANNUAL = "teacher_annual", "Teacher annual"
        INSTITUTION = "institution", "Institution"

    class Status(models.TextChoices):
        TRIALING = "trialing", "Trialing"
        ACTIVE = "active", "Active"
        PAUSED = "paused", "Paused"
        CANCELED = "canceled", "Canceled"
        EXPIRED = "expired", "Expired"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="managed_subscriptions",
    )
    institution = models.ForeignKey(
        Institution,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="subscriptions",
    )
    plan = models.CharField(max_length=32, choices=Plan.choices)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.ACTIVE)
    teacher_seats = models.PositiveIntegerField(default=1)
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True)
    managed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="subscriptions_managed",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(user__isnull=False, institution__isnull=True)
                    | models.Q(user__isnull=True, institution__isnull=False)
                ),
                name="subscription_exactly_one_scope",
            ),
        ]
        ordering = ["-updated_at"]

    def __str__(self):
        target = self.institution or self.user
        return f"{target} · {self.plan} · {self.status}"



class Invoice(models.Model):
    """Manual NPR ledger. Amounts are integer paisa."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    subscription = models.ForeignKey(Subscription, on_delete=models.PROTECT)
    number = models.CharField(max_length=48, unique=True)
    plan = models.CharField(max_length=32)
    amount = models.PositiveBigIntegerField()
    due = models.DateField(db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    void_reason = models.CharField(max_length=200, blank=True)

    class Meta:
        constraints = [models.CheckConstraint(condition=models.Q(amount__gt=0), name="invoice_positive")]


class Payment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    invoice = models.ForeignKey(Invoice, on_delete=models.PROTECT, related_name="payments")
    reference = models.CharField(max_length=64, unique=True)
    method = models.CharField(max_length=16)
    amount = models.PositiveBigIntegerField()
    received = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)
    reversal_reason = models.CharField(max_length=200, blank=True)

    class Meta:
        constraints = [models.CheckConstraint(condition=models.Q(amount__gt=0), name="payment_positive")]


class AcademicGrade(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    institution = models.ForeignKey(Institution, on_delete=models.CASCADE, related_name="academic_grades")
    name = models.CharField(max_length=50)

    class Meta:
        ordering = ["name"]
        constraints = [models.UniqueConstraint(fields=["institution", "name"], name="unique_institution_grade")]


class AcademicSection(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    grade = models.ForeignKey(AcademicGrade, on_delete=models.CASCADE, related_name="sections")
    name = models.CharField(max_length=50)
    room = models.CharField(max_length=60, blank=True)

    class Meta:
        ordering = ["name"]
        constraints = [models.UniqueConstraint(fields=["grade", "name"], name="unique_grade_section")]


class AcademicSubject(models.Model):
    # A link, not a new access boundary. Unlinking never deletes the teaching record.
    classroom = models.OneToOneField(Classroom, primary_key=True, on_delete=models.CASCADE,
                                    related_name="academic_subject")
    section = models.ForeignKey(AcademicSection, on_delete=models.CASCADE, related_name="subjects")
    name = models.CharField(max_length=70)
    elective = models.BooleanField(default=False)

    class Meta:
        ordering = ["name"]
        constraints = [models.UniqueConstraint(fields=["section", "name"], name="unique_section_subject")]


    lead = models.ForeignKey(InstitutionMembership, null=True, blank=True, on_delete=models.SET_NULL,
                             related_name="lead_subjects")
    managed_link = models.OneToOneField("classrooms.ClassMembership", null=True, blank=True,
                                       on_delete=models.SET_NULL, related_name="lead_assignment")


class SectionEnrollment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    section = models.ForeignKey(AcademicSection, on_delete=models.CASCADE, related_name="enrollments")
    member = models.ForeignKey(InstitutionMembership, on_delete=models.CASCADE, related_name="enrollments")
    electives = models.ManyToManyField(AcademicSubject, blank=True)
    # Only links actually created by enrollment may be withdrawn by a transfer.
    grants = models.ManyToManyField("classrooms.ClassMembership", blank=True, related_name="section_grants")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["section", "member"], name="one_section_enrollment")]


class AcademicPlan(models.Model):
    section = models.OneToOneField(AcademicSection, primary_key=True, on_delete=models.CASCADE, related_name="plan")
    week = models.JSONField(default=dict)
    draft = models.JSONField(null=True, blank=True)
    changes = models.JSONField(default=dict)
    starts = models.DateField(null=True, blank=True)


class AcademicNotice(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    institution = models.ForeignKey(Institution, on_delete=models.CASCADE)
    recipients = models.ManyToManyField(InstitutionMembership)
    subject = models.ForeignKey(AcademicSubject, null=True, on_delete=models.CASCADE)
    title = models.CharField(max_length=180)
    detail = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)


class SectionOpening(models.Model):
    """Immutable binding to an individual dated board shift, never a general class grant."""
    shift_id = models.UUIDField(primary_key=True)
    section = models.ForeignKey(AcademicSection, on_delete=models.PROTECT)
    classroom = models.ForeignKey(Classroom, on_delete=models.PROTECT)
    day = models.DateField()
    slot = models.PositiveSmallIntegerField()
    teachers = models.ManyToManyField(InstitutionMembership)
