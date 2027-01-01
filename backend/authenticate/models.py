import uuid

from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils import timezone
from django.utils.crypto import salted_hmac


class User(AbstractUser):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True, null=True, blank=True)
    display_name = models.CharField(max_length=150)
    phone = models.CharField(max_length=80, blank=True)
    institution = models.CharField(max_length=180, blank=True)
    must_change_password = models.BooleanField(default=False)
    # Explicit provenance: never assume an imported or managed account was self-registered.
    self_service_account = models.BooleanField(default=False, editable=False)
    board_credential_epoch = models.UUIDField(default=uuid.uuid4, editable=False)
    # Empty for existing accounts so unaffected sessions survive migration.
    account_credential_epoch = models.CharField(max_length=32, blank=True, default="", editable=False)

    def rotate_account_credentials(self):
        self.account_credential_epoch = uuid.uuid4().hex

    def _get_session_auth_hash(self, secret=None):
        if not self.account_credential_epoch:
            return super()._get_session_auth_hash(secret=secret)
        return salted_hmac(
            "kakshya.account-session.v2",
            f"{self.password}:{self.account_credential_epoch}",
            secret=secret, algorithm="sha256",
        ).hexdigest()


    def __str__(self):
        return self.display_name or self.email or self.username


class TeachingEntitlement(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="teaching_entitlement",
    )
    independent_plan = models.CharField(
        max_length=12, blank=True, default="", choices=[("free", "Free"), ("extended", "Extended")],
    )
    enabled = models.BooleanField(default=False)
    # Institution-provisioned teachers may teach assigned classes without
    # receiving permission to create their own independent classrooms.
    personal_class_creation_allowed = models.BooleanField(default=True)
    enabled_at = models.DateTimeField(null=True, blank=True)
    granted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="teaching_entitlements_granted",
    )

    def __str__(self):
        return f"{self.user} teaching={self.enabled}"

class TeachingAccessRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        DECLINED = "declined", "Declined"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="teaching_access_request",
    )
    teaching_context = models.CharField(max_length=120)
    subjects = models.CharField(max_length=500)
    student_count = models.CharField(max_length=120, blank=True)
    phone = models.CharField(max_length=80, blank=True)
    note = models.TextField(blank=True)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDING)
    requested_at = models.DateTimeField(default=timezone.now)
    resolved_at = models.DateTimeField(null=True, blank=True)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="teaching_access_requests_resolved",
    )

    class Meta:
        ordering = ["-requested_at"]

    def __str__(self):
        return f"{self.user} teaching request={self.status}"



class EmailVerificationState(models.Model):
    """Email ownership proof; legacy and institution-managed accounts may lack a row.

    An unverified self-registered account must remain inactive until the
    confirmation endpoint validates a single-use, time-limited link.
    """

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name="email_verification_state",
    )
    required_for_activation = models.BooleanField(default=False)
    verified_at = models.DateTimeField(null=True, blank=True)
    verified_email = models.EmailField(blank=True, default="")
    pending_email = models.EmailField(blank=True, default="")
    token_nonce = models.CharField(max_length=96, blank=True, default="")
    last_sent_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"email verification for {self.user_id}"


class GoogleIdentity(models.Model):
    """A single Google account binding; email alone is never an identity key."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
        related_name="google_identity",
    )
    subject = models.CharField(max_length=255, unique=True, editable=False)
    credential_fence = models.CharField(max_length=64, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)



class GoogleOAuthChallenge(models.Model):
    """A short-lived, atomically consumed challenge shared across workers."""

    state_digest = models.CharField(max_length=64, primary_key=True, editable=False)
    expires_at = models.DateTimeField(db_index=True)
