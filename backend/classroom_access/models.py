"""Institution classroom access *foundations*.

These are not Django users. No class login or daily PIN grants teaching rights
until the separate shift-activation and scoped teaching-grant API is built.
"""
import uuid

from django.conf import settings
from django.db import models


class ClassAccount(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    classroom = models.OneToOneField(
        "classrooms.Classroom", on_delete=models.PROTECT, related_name="class_account",
    )
    login_name = models.CharField(max_length=80, unique=True, db_index=True)
    password_hash = models.CharField(max_length=255)
    enabled = models.BooleanField(default=True)
    generation = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    rotated_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"class account for {self.classroom_id}"


class WeeklyRoutine(models.Model):
    """Coordinator-owned recurring class shift. Never grants board access by itself.

    A row creates at most one dated ClassShift per local day. The room is explicit:
    sharing a room allocation does not let another board claim this routine.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    classroom = models.ForeignKey(
        "classrooms.Classroom", on_delete=models.PROTECT, related_name="weekly_routines",
    )
    room = models.ForeignKey(
        "classroom_access.RoomDevice", on_delete=models.PROTECT, related_name="weekly_routines",
    )
    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT,
        related_name="weekly_classroom_routines",
    )
    subject = models.CharField(max_length=180, blank=True)
    label = models.CharField(max_length=80)
    weekdays = models.JSONField(default=list)
    start_time = models.TimeField()
    end_time = models.TimeField()
    effective_from = models.DateField()
    effective_until = models.DateField(null=True, blank=True)
    auto_prepare = models.BooleanField(default=True)
    enabled = models.BooleanField(default=True)
    revision = models.PositiveBigIntegerField(default=0)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="created_weekly_classroom_routines",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["start_time", "label", "id"]


class WeeklyRoutinePeriod(models.Model):
    """A repeating teacher period within one continuous weekly shift.

    Breaks are gaps between periods. A period may run on a subset of the
    shift's weekdays; dated TeachingPeriod rows keep history immutable.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    routine = models.ForeignKey(
        WeeklyRoutine, on_delete=models.PROTECT, related_name="period_templates",
    )
    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="weekly_shift_periods",
    )
    subject = models.CharField(max_length=180)
    weekdays = models.JSONField(default=list)
    start_time = models.TimeField()
    end_time = models.TimeField()
    position = models.PositiveSmallIntegerField()

    class Meta:
        ordering = ["start_time", "position"]
        constraints = [
            models.UniqueConstraint(
                fields=["routine", "position"],
                name="unique_weekly_shift_period_position",
            ),
        ]


class WeeklyRoutineDayOverride(models.Model):
    """Date-only timetable replacement, without changing future weeks."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    routine = models.ForeignKey(
        WeeklyRoutine, on_delete=models.PROTECT, related_name="day_overrides",
    )
    local_date = models.DateField()
    label = models.CharField(max_length=80)
    start_time = models.TimeField()
    end_time = models.TimeField()
    periods = models.JSONField(default=list)
    reason = models.CharField(max_length=180, blank=True)
    revision = models.PositiveBigIntegerField(default=0)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="created_weekly_day_overrides",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["routine", "local_date"], name="unique_weekly_day_override",
            ),
        ]
        ordering = ["local_date"]


class WeeklyRoutineSkip(models.Model):
    """Explicit, auditable calendar exception. A skipped day never regenerates."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    routine = models.ForeignKey(
        WeeklyRoutine, on_delete=models.PROTECT, related_name="skipped_dates",
    )
    local_date = models.DateField()
    reason = models.CharField(max_length=180, default="No class")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="weekly_classroom_skips",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["routine", "local_date"], name="unique_routine_skip_date",
            ),
        ]


class ClassShift(models.Model):
    class Status(models.TextChoices):
        PLANNED = "planned", "Planned"
        ACTIVE = "active", "Active"
        CLOSING = "closing", "Closing"
        CLOSED = "closed", "Closed"
        CANCELLED = "cancelled", "Cancelled"
        RECOVERY = "recovery", "Recovery required"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    classroom = models.ForeignKey(
        "classrooms.Classroom", on_delete=models.PROTECT, related_name="class_access_shifts",
    )
    local_date = models.DateField()
    weekly_routine = models.ForeignKey(
        WeeklyRoutine, null=True, blank=True, on_delete=models.PROTECT,
        related_name="dated_shifts",
    )
    timezone_name = models.CharField(max_length=64, default="Asia/Kathmandu")
    label = models.CharField(max_length=80)
    opens_at = models.DateTimeField()
    closes_at = models.DateTimeField()
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PLANNED)
    activated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT,
        related_name="activated_class_shifts",
    )
    activated_at = models.DateTimeField(null=True, blank=True)
    revision = models.PositiveBigIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["classroom", "local_date", "label"],
                name="unique_class_shift_date_label",
            ),
            models.UniqueConstraint(
                fields=["weekly_routine", "local_date"],
                condition=models.Q(weekly_routine__isnull=False),
                name="unique_weekly_routine_shift_day",
            ),
        ]
        ordering = ["opens_at", "label"]

    def __str__(self):
        return f"{self.classroom_id}: {self.local_date} {self.label}"


class TeachingPeriod(models.Model):
    class Status(models.TextChoices):
        SCHEDULED = "scheduled", "Scheduled"
        ACTIVE = "active", "Active"
        INTERRUPTED = "interrupted", "Interrupted"
        FINALIZING = "finalizing", "Finalizing"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    shift = models.ForeignKey(ClassShift, on_delete=models.PROTECT, related_name="periods")
    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="assigned_institution_periods",
    )
    position = models.PositiveSmallIntegerField()
    subject = models.CharField(max_length=180)
    scheduled_start_at = models.DateTimeField()
    scheduled_end_at = models.DateTimeField()
    effective_start_at = models.DateTimeField()
    effective_end_at = models.DateTimeField()
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.SCHEDULED)
    teaching_session = models.OneToOneField(
        "teaching.TeachingSession", on_delete=models.PROTECT, null=True, blank=True,
        related_name="institution_period",
    )
    revision = models.PositiveBigIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["shift", "position"], name="unique_class_shift_period_position",
            ),
        ]
        ordering = ["shift__opens_at", "position"]


class TeacherDailyPin(models.Model):
    """Four-digit, institution-scoped secondary verifier, never a password."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    institution = models.ForeignKey(
        "operations.Institution", on_delete=models.PROTECT,
        related_name="classroom_daily_pins",
    )
    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="institution_daily_pins",
    )
    local_date = models.DateField()
    # Keyed HMAC (not unsalted hash): protects a 10,000-choice secret at rest
    # unless both database and the independent server-side pepper are stolen.
    pin_verifier = models.CharField(max_length=64)
    issued_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="issued_classroom_daily_pins",
    )
    issued_at = models.DateTimeField(auto_now_add=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    generation = models.PositiveIntegerField(default=1)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["institution", "teacher", "local_date"],
                name="unique_institution_teacher_day_pin",
            ),
            models.UniqueConstraint(
                fields=["institution", "local_date", "pin_verifier"],
                name="unique_institution_day_pin_value",
            ),
        ]


class ClassroomAccessAudit(models.Model):
    """No secret or raw class/password/PIN token may enter this table."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    classroom = models.ForeignKey(
        "classrooms.Classroom", null=True, blank=True, on_delete=models.PROTECT,
        related_name="classroom_access_audit",
    )
    institution = models.ForeignKey(
        "operations.Institution", on_delete=models.PROTECT,
        related_name="classroom_access_audit",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="classroom_access_audit_events",
    )
    action = models.CharField(max_length=64)
    target_id = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class ClassLobbySession(models.Model):
    """Dedicated, revocable class-only cookie; never a Django user session."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    class_account = models.ForeignKey(
        ClassAccount, on_delete=models.PROTECT, related_name="lobby_sessions",
    )
    token_digest = models.CharField(max_length=64, unique=True, db_index=True)
    account_generation = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"class lobby {self.class_account_id}"



class RoomDevice(models.Model):
    """One physical room board, allowed to host several institution classes."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    institution = models.ForeignKey(
        "operations.Institution", on_delete=models.PROTECT, related_name="room_devices",
    )
    name = models.CharField(max_length=80)
    classrooms = models.ManyToManyField(
        "classrooms.Classroom", related_name="room_devices", blank=True,
    )
    enabled = models.BooleanField(default=True)
    generation = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    paired_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["institution", "name"], name="unique_room_device_institution_name",
            ),
        ]
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.institution_id})"


class RoomPairingCode(models.Model):
    """Short-lived, coordinator-issued, one-use high-entropy pairing code."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    room = models.ForeignKey(
        RoomDevice, on_delete=models.PROTECT, related_name="pairing_codes",
    )
    code_digest = models.CharField(max_length=64, unique=True, db_index=True)
    generation = models.PositiveIntegerField()
    issued_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="issued_room_pairing_codes",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    consumed_at = models.DateTimeField(null=True, blank=True)


class RoomDeviceSession(models.Model):
    """Revocable room-scoped cookie, never a Django personal-user session."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    room = models.ForeignKey(
        RoomDevice, on_delete=models.PROTECT, related_name="device_sessions",
    )
    token_digest = models.CharField(max_length=64, unique=True, db_index=True)
    device_generation = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)




class InstitutionDailyClassPin(models.Model):
    """Single rotating institution/day code, never a personal credential."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    institution = models.ForeignKey(
        "operations.Institution", on_delete=models.PROTECT,
        related_name="shared_classroom_daily_pins",
    )
    local_date = models.DateField()
    verifier = models.CharField(max_length=64)
    generation = models.PositiveIntegerField(default=1)
    issued_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="issued_shared_classroom_pins",
    )
    issued_at = models.DateTimeField(auto_now_add=True)
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["institution", "local_date"],
                name="unique_shared_pin_institution_day",
            ),
        ]


class ShiftTeachingState(models.Model):
    """One active *board-local* teaching claim per opened class shift.

    A PIN claim is not personal-account authentication. Never use this state
    to authorize private teacher Library resources or Django user requests.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    shift = models.OneToOneField(
        ClassShift, on_delete=models.PROTECT, related_name="board_teaching",
    )
    room_session = models.ForeignKey(
        RoomDeviceSession, null=True, blank=True, on_delete=models.PROTECT,
        related_name="teaching_states",
    )
    lobby_session = models.ForeignKey(
        ClassLobbySession, null=True, blank=True, on_delete=models.PROTECT,
        related_name="teaching_states",
    )
    current_teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT,
        related_name="claimed_class_board_sessions",
    )
    started_at = models.DateTimeField(null=True, blank=True)
    failed_attempts = models.PositiveSmallIntegerField(default=0)
    failed_window_at = models.DateTimeField(null=True, blank=True)
    locked_until = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(room_session__isnull=False, lobby_session__isnull=True)
                    | models.Q(room_session__isnull=True, lobby_session__isnull=False)
                ),
                name="shift_teaching_one_board_session",
            ),
        ]


class ShiftTeacherPinUse(models.Model):
    """One use per teacher, shift and physical room; fresh daily PIN each date.

    Different shifts or different paired rooms may reuse today's same PIN.
    A legacy class-login board has its own once-per-shift rule.
    """

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    shift = models.ForeignKey(
        ClassShift, on_delete=models.PROTECT, related_name="pin_uses",
    )
    classroom = models.ForeignKey(
        "classrooms.Classroom", on_delete=models.PROTECT,
        related_name="class_board_pin_uses",
    )
    room = models.ForeignKey(
        RoomDevice, null=True, blank=True, on_delete=models.PROTECT,
        related_name="class_pin_uses",
    )
    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT,
        related_name="class_board_pin_uses",
    )
    local_date = models.DateField()
    pin_generation = models.PositiveIntegerField()
    used_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["shift", "room", "teacher"],
                condition=models.Q(room__isnull=False),
                name="unique_room_shift_teacher_pin_use",
            ),
            models.UniqueConstraint(
                fields=["shift", "teacher"],
                condition=models.Q(room__isnull=True),
                name="unique_legacy_shift_teacher_pin_use",
            ),
        ]


class ShiftActivationChallenge(models.Model):
    """One-time QR challenge; teacher must approve through personal auth."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    shift = models.ForeignKey(
        ClassShift, on_delete=models.PROTECT, related_name="activation_challenges",
    )
    lobby_session = models.ForeignKey(
        ClassLobbySession, null=True, blank=True, on_delete=models.PROTECT,
        related_name="shift_activation_challenges",
    )
    room_session = models.ForeignKey(
        RoomDeviceSession, null=True, blank=True, on_delete=models.PROTECT,
        related_name="shift_activation_challenges",
    )
    token_digest = models.CharField(max_length=64, unique=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    consumed_at = models.DateTimeField(null=True, blank=True)
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True,
        related_name="approved_class_shift_challenges",
    )

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(lobby_session__isnull=False, room_session__isnull=True)
                    | models.Q(lobby_session__isnull=True, room_session__isnull=False)
                ),
                name="shift_qr_exactly_one_board_session",
            ),
        ]


class BoardConnectionRequest(models.Model):
    """Temporary device proof plus a coordinator-approved room, never a user session."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code_digest = models.CharField(max_length=64, unique=True)
    device_digest = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField(db_index=True)
    room = models.ForeignKey(RoomDevice, null=True, blank=True, on_delete=models.CASCADE)
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE)
    room_generation = models.PositiveIntegerField(null=True, blank=True)
    room_name = models.CharField(max_length=80, blank=True)
    consumed_at = models.DateTimeField(null=True, blank=True)


class IndependentBoardPass(models.Model):
    """Single-use credential for one independent class, never a user session."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    classroom = models.ForeignKey("classrooms.Classroom", on_delete=models.CASCADE)
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    session = models.OneToOneField("teaching.TeachingSession", null=True, on_delete=models.CASCADE)
    pin_digest = models.CharField(max_length=64, null=True, unique=True)
    token_digest = models.CharField(max_length=64, blank=True)
    credential_binding = models.CharField(max_length=64, blank=True, default="")
    expires_at = models.DateTimeField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["classroom", "teacher"], name="one_independent_board_per_teacher_class"),
        ]


class PortableTeacherPin(models.Model):
    """One private reusable teacher credential per Nepal calendar day."""
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    local_date = models.DateField()
    nonce = models.UUIDField(default=uuid.uuid4)
    verifier = models.CharField(max_length=64, unique=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["teacher", "local_date"], name="one_portable_teacher_pin_per_day"),
        ]


class PersonalTeachingSlot(models.Model):
    """Teacher-managed reminders; never authorize a managed room or lesson."""
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    teacher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    classroom = models.ForeignKey("classrooms.Classroom", on_delete=models.CASCADE)
    date = models.DateField(null=True, blank=True)
    weekday = models.PositiveSmallIntegerField(null=True, blank=True)
    starts_at = models.TimeField()
    ends_at = models.TimeField()
    location = models.CharField(max_length=120, blank=True)

    class Meta:
        ordering = ["starts_at", "id"]
        constraints = [
            models.CheckConstraint(condition=(
                models.Q(date__isnull=False, weekday__isnull=True)
                | models.Q(date__isnull=True, weekday__gte=0, weekday__lte=6, weekday__isnull=False)
            ), name="personal_slot_date_or_weekday"),
            models.CheckConstraint(condition=models.Q(ends_at__gt=models.F("starts_at")), name="personal_slot_positive_duration"),
        ]
