"""Real two-connection PostgreSQL security concurrency tests.

Unlike the deterministic mock-based lock tests, these use TransactionTestCase,
one transaction per thread, and pg_blocking_pids() to PROVE a worker actually
waited for the institution row lock before its authorization decision.

Run only against Django's isolated, disposable PostgreSQL TEST database.
Never use live records or point TEST['NAME'] at a deployed database.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from queue import Empty, Queue
from time import monotonic, sleep
from unittest.mock import patch

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import connection, connections, transaction
from django.test import TransactionTestCase, override_settings

from authenticate.models import User
from classrooms.models import Classroom, ClassMembership
from operations.models import Institution, InstitutionMembership
from teaching.models import TeachingSession

from .models import (
    ClassAccount, ClassLobbySession, ClassShift, ClassroomAccessAudit,
    InstitutionDailyClassPin, ShiftTeachingState, TeacherDailyPin, RoomDevice,
)
from .services import (
    issue_teacher_daily_pin, recover_teacher_daily_pin,
    revoke_teacher_daily_pin, revoke_teacher_pins_for_membership_change,
)
from .teaching_services import claim_shift_teacher, issue_shared_pin, revoke_shared_pin
from .lobby_services import create_shift_activation_challenge, approve_shift_activation
from .test_room_pairing import RoomBoardPairingTests


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
    # The reused RoomBoardPairingTests fixture calls cache.clear().
    # Never let a security test flush an external/shared Redis cache.
    CACHES={
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": "isolated-postgres-pin-concurrency",
        },
    },
)
class PostgresPinConcurrencyTests(TransactionTestCase):
    """Separate DB connections with a real blocked SELECT FOR UPDATE.

    Keep the test DB disposable: TransactionTestCase flushes its rows and may
    execute destructive cleanup. It is never suitable for the current live DB.
    """

    def setUp(self):
        if connection.vendor != "postgresql":
            self.fail(
                "PIN concurrency release gate requires an isolated PostgreSQL "
                "test database; SQLite is NOT a passing or skipped result."
            )
        # Reuse established room/shift fixture creation, not TestCase's
        # wrapping transaction (this class inherits TransactionTestCase).
        RoomBoardPairingTests.setUp(self)

    @staticmethod
    def _worker(operation, org_id, issuer_id, teacher_id, shift_id, lobby_id, ready, challenge_token=None):
        """Load users before the parent changes DB roles, then block on the row."""
        connections["default"].close()
        signalled = False
        try:
            institution = Institution.objects.get(pk=org_id)
            issuer = User.objects.get(pk=issuer_id)
            teacher = User.objects.get(pk=teacher_id)
            shift = ClassShift.objects.get(pk=shift_id)
            lobby = (ClassLobbySession.objects.get(pk=lobby_id)
                     if lobby_id is not None else None)

            with connection.cursor() as cursor:
                # Fail rather than hang if there is an unexpected lock-order
                # deadlock or a worker waits beyond the test's safety budget.
                cursor.execute("SET lock_timeout = '8000ms'")
                cursor.execute("SELECT pg_backend_pid()")
                worker_pid = cursor.fetchone()[0]
            ready.put(("ready", worker_pid))
            signalled = True

            try:
                if operation == "delegated_issue":
                    issue_teacher_daily_pin(
                        coordinator=issuer, institution=institution,
                        teacher=teacher, on_date=shift.local_date,
                    )
                elif operation == "delegated_revoke":
                    revoke_teacher_daily_pin(
                        coordinator=issuer, institution=institution,
                        teacher=teacher, on_date=shift.local_date,
                    )
                elif operation == "self_issue":
                    issue_teacher_daily_pin(
                        coordinator=teacher, institution=institution,
                        teacher=teacher, on_date=shift.local_date,
                        self_service=True,
                    )
                elif operation == "reveal":
                    recover_teacher_daily_pin(
                        institution=institution, teacher=teacher,
                        on_date=shift.local_date,
                    )
                elif operation == "shared_issue":
                    issue_shared_pin(coordinator=issuer, institution=institution)
                elif operation == "shared_revoke":
                    revoke_shared_pin(coordinator=issuer, institution=institution)
                elif operation == "board_approve":
                    approve_shift_activation(
                        challenge_token=challenge_token, teacher=teacher, confirmed=True,
                        now=shift.opens_at + timedelta(minutes=10),
                    )
                elif operation == "board_claim":
                    # The fabricated lobby is only for isolating the row-lock
                    # authorization boundary. Real board binding/QR has its
                    # own HTTP attack tests; no bypass is added to production.
                    with patch("classroom_access.teaching_services._require_board_binding"):
                        claim_shift_teacher(
                            shift=shift, teacher_id=str(teacher.pk),
                            pin="0000", lobby_session=lobby, now=shift.opens_at
                            + timedelta(minutes=10),
                        )
                else:
                    raise AssertionError(f"Unknown test operation: {operation}")
            except (PermissionDenied, ValidationError) as exc:
                return ("denied", type(exc).__name__)
            return ("allowed", None)
        except Exception as exc:
            # A worker that cannot load fixtures must report its real error;
            # otherwise the parent only sees an unhelpful queue timeout.
            if not signalled:
                ready.put_nowait(("error", f"{type(exc).__name__}: {exc}"))
            raise
        finally:
            connections["default"].close()

    def _await_real_row_block(self, worker_pid, holder_pid):
        """Observe the worker blocked by THIS parent's real PostgreSQL PID."""
        deadline = monotonic() + 5
        while monotonic() < deadline:
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_blocking_pids(%s)", [worker_pid])
                blockers = cursor.fetchone()[0]
            if holder_pid in blockers:
                return True
            sleep(0.02)
        return False

    def _compete(self, operation, mutate, *, lobby_id=None, challenge_token=None):
        """Commit a permission change while a separate worker waits on org."""
        ready = Queue(maxsize=1)
        with ThreadPoolExecutor(max_workers=1) as pool:
            with transaction.atomic():
                Institution.objects.select_for_update().get(pk=self.org.pk)
                with connection.cursor() as cursor:
                    cursor.execute("SELECT pg_backend_pid()")
                    holder_pid = cursor.fetchone()[0]

                future = pool.submit(
                    self._worker, operation, self.org.pk, self.coordinator.pk,
                    self.teacher.pk, self.shift.pk, lobby_id, ready, challenge_token,
                )
                try:
                    signal, detail = ready.get(timeout=8)
                except Empty:
                    # The atomic context releases the holder's row lock on
                    # error, so the pool can then close its worker safely.
                    if future.done():
                        future.result()  # Surface the true worker exception.
                    raise AssertionError(
                        "PostgreSQL worker did not report its PID before "
                        "the readiness timeout."
                    )
                if signal != "ready":
                    raise AssertionError(f"PostgreSQL worker setup failed: {detail}")
                worker_pid = detail
                self.assertNotEqual(worker_pid, holder_pid)
                blocked = self._await_real_row_block(worker_pid, holder_pid)
                # Only apply the test's simulated revocation if we actually
                # observed the worker waiting on THIS PostgreSQL transaction.
                # Otherwise this could accidentally test a different race.
                if blocked:
                    mutate()

            # The parent lock has now been released on both success/failure.
            outcome = future.result(timeout=12)
        self.assertTrue(
            blocked,
            "Worker never reached an observed PostgreSQL row-lock wait; "
            "permission mutation was intentionally not applied.",
        )
        return outcome

    def _revoke_teacher(self):
        InstitutionMembership.objects.filter(
            institution=self.org, user=self.teacher,
        ).update(active=False)
        ClassMembership.objects.filter(
            classroom__organization=self.org, user=self.teacher,
        ).update(status=ClassMembership.Status.PAUSED)
        revoke_teacher_pins_for_membership_change(
            institution=self.org, teacher=self.teacher, actor=self.coordinator,
        )

    def _revoke_coordinator(self):
        InstitutionMembership.objects.filter(
            institution=self.org, user=self.coordinator,
        ).update(active=False)

    def _disable_coordinator(self):
        User.objects.filter(pk=self.coordinator.pk).update(is_active=False)

    def _disable_teacher(self):
        User.objects.filter(pk=self.teacher.pk).update(is_active=False)

    def test_disabled_coordinator_cannot_issue_after_real_row_lock(self):
        result = self._compete("delegated_issue", self._disable_coordinator)
        self.assertEqual(result, ("denied", "PermissionDenied"))
        self.assertFalse(TeacherDailyPin.objects.filter(
            institution=self.org, teacher=self.teacher,
        ).exists())

    def test_disabled_teacher_cannot_issue_self_pin_after_real_row_lock(self):
        result = self._compete("self_issue", self._disable_teacher)
        self.assertEqual(result, ("denied", "ValidationError"))
        self.assertFalse(TeacherDailyPin.objects.filter(
            institution=self.org, teacher=self.teacher,
        ).exists())

    def test_revoked_coordinator_cannot_issue_after_waiting_on_real_row_lock(self):
        result = self._compete("delegated_issue", self._revoke_coordinator)
        self.assertEqual(result, ("denied", "PermissionDenied"))
        self.assertFalse(TeacherDailyPin.objects.filter(
            institution=self.org, teacher=self.teacher,
        ).exists())

    def test_revoked_coordinator_cannot_issue_shared_pin_after_row_lock(self):
        result = self._compete("shared_issue", self._revoke_coordinator)
        self.assertEqual(result, ("denied", "PermissionDenied"))
        self.assertFalse(InstitutionDailyClassPin.objects.filter(
            institution=self.org,
        ).exists())

    def test_revoked_coordinator_cannot_revoke_teacher_pin_after_row_lock(self):
        issue_teacher_daily_pin(
            coordinator=self.teacher, institution=self.org,
            teacher=self.teacher, on_date=self.shift.local_date,
            self_service=True,
        )
        result = self._compete("delegated_revoke", self._revoke_coordinator)
        self.assertEqual(result, ("denied", "PermissionDenied"))
        pin = TeacherDailyPin.objects.get(
            institution=self.org, teacher=self.teacher,
            local_date=self.shift.local_date,
        )
        self.assertIsNone(pin.revoked_at)
        self.assertEqual(pin.generation, 1)

    def test_revoked_coordinator_cannot_revoke_shared_pin_after_row_lock(self):
        issue_shared_pin(coordinator=self.coordinator, institution=self.org)
        result = self._compete("shared_revoke", self._revoke_coordinator)
        self.assertEqual(result, ("denied", "PermissionDenied"))
        pin = InstitutionDailyClassPin.objects.get(institution=self.org)
        self.assertIsNone(pin.revoked_at)
        self.assertEqual(pin.generation, 1)

    def test_removed_teacher_cannot_issue_self_pin_after_real_row_lock(self):
        result = self._compete("self_issue", self._revoke_teacher)
        self.assertEqual(result, ("denied", "ValidationError"))
        self.assertFalse(TeacherDailyPin.objects.filter(
            institution=self.org, teacher=self.teacher,
        ).exists())

    def test_revoke_wins_over_inflight_pin_reveal(self):
        pin = issue_teacher_daily_pin(
            coordinator=self.teacher, institution=self.org,
            teacher=self.teacher, on_date=self.shift.local_date,
            self_service=True,
        )["pin"]
        result = self._compete("reveal", self._revoke_teacher)
        self.assertEqual(result, ("denied", "PermissionDenied"))
        record = TeacherDailyPin.objects.get(
            institution=self.org, teacher=self.teacher,
            local_date=self.shift.local_date,
        )
        self.assertIsNotNone(record.revoked_at)
        self.assertFalse(ClassroomAccessAudit.objects.filter(
            institution=self.org, actor=self.teacher,
            action="teacher_daily_pin_self_viewed",
        ).exists())
        # No new secret may be returned or generated on the stale request.
        self.assertEqual(len(pin), 4)

    def test_disabled_account_cannot_reveal_pin_after_real_row_lock(self):
        issue_teacher_daily_pin(
            coordinator=self.teacher, institution=self.org,
            teacher=self.teacher, on_date=self.shift.local_date,
            self_service=True,
        )
        result = self._compete("reveal", self._disable_teacher)
        self.assertEqual(result, ("denied", "PermissionDenied"))
        self.assertFalse(ClassroomAccessAudit.objects.filter(
            institution=self.org, actor=self.teacher,
            action="teacher_daily_pin_self_viewed",
        ).exists())

    def test_board_claim_cannot_beat_committed_teacher_removal(self):
        issue_teacher_daily_pin(
            coordinator=self.teacher, institution=self.org,
            teacher=self.teacher, on_date=self.shift.local_date,
            self_service=True,
        )
        self.shift.status = ClassShift.Status.ACTIVE
        self.shift.save(update_fields=["status"])
        class_account = ClassAccount.objects.create(
            classroom=self.management, login_name="race-lobby-account",
            password_hash="no-personal-account-access",
        )
        lobby = ClassLobbySession.objects.create(
            class_account=class_account, token_digest="9" * 64,
            account_generation=class_account.generation,
            expires_at=self.now + timedelta(hours=2),
        )
        state = ShiftTeachingState.objects.create(
            shift=self.shift, lobby_session=lobby,
        )

        result = self._compete(
            "board_claim", self._revoke_teacher, lobby_id=lobby.pk,
        )
        self.assertEqual(result, ("denied", "PermissionDenied"))
        state.refresh_from_db()
        self.assertIsNone(state.current_teacher_id)
        self.assertFalse(TeachingSession.objects.filter(
            classroom=self.management, started_by=self.teacher,
            status=TeachingSession.Status.ACTIVE,
        ).exists())

    def test_uncontested_teacher_issue_succeeds_after_lock_is_released(self):
        # A control: the harness must not simply return "denied" for every
        # request. Genuine authorized work should continue after release.
        result = self._compete("self_issue", lambda: None)
        self.assertEqual(result, ("allowed", None))
        self.assertTrue(TeacherDailyPin.objects.filter(
            institution=self.org, teacher=self.teacher,
            local_date=self.shift.local_date, revoked_at__isnull=True,
        ).exists())

    def test_board_approval_cannot_beat_committed_teacher_removal(self):
        account = ClassAccount.objects.create(
            classroom=self.management, login_name="race-approval-account",
            password_hash="test-only",
        )
        lobby = ClassLobbySession.objects.create(
            class_account=account, token_digest="8" * 64,
            account_generation=account.generation,
            expires_at=self.now + timedelta(hours=2),
        )
        _, token = create_shift_activation_challenge(
            shift_id=self.shift.pk, session=lobby, now=self.now,
        )
        result = self._compete("board_approve", self._revoke_teacher,
                               lobby_id=lobby.pk, challenge_token=token)
        self.assertEqual(result, ("denied", "PermissionDenied"))
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.status, ClassShift.Status.PLANNED)
        self.assertFalse(ShiftTeachingState.objects.filter(shift=self.shift).exists())


    @staticmethod
    def _configuration_worker(operation, org_id, issuer_id, classroom_id, room_id, member_id, ready):
        """Execute production configuration code on an independent connection."""
        connections["default"].close()
        signalled = False
        try:
            institution = Institution.objects.get(pk=org_id)
            issuer = User.objects.get(pk=issuer_id)
            with connection.cursor() as cursor:
                cursor.execute("SET lock_timeout = '8000ms'")
                cursor.execute("SELECT pg_backend_pid()")
                worker_pid = cursor.fetchone()[0]
            ready.put(("ready", worker_pid))
            signalled = True
            from .room_services import create_room, rename_room
            if operation == "create_room":
                return str(create_room(coordinator=issuer, institution=institution,
                    name="Concurrent classroom", class_ids=[str(classroom_id)]).pk)
            if operation == "rename_room":
                return str(rename_room(coordinator=issuer, room=RoomDevice.objects.get(pk=room_id),
                    name="Concurrent rename", class_ids=[str(classroom_id)]).pk)
            if operation == "assign":
                from rest_framework.test import APIRequestFactory, force_authenticate
                from classrooms.institution_views import InstitutionClassAssignmentView
                request = APIRequestFactory().post("/", {"membership_id": str(member_id)}, format="json")
                force_authenticate(request, user=issuer)
                return InstitutionClassAssignmentView.as_view()(
                    request, org_id=org_id, class_id=classroom_id,
                ).status_code
            if operation == "materialize":
                from .weekly_routines import ensure_weekly_day
                return ensure_weekly_day(room=RoomDevice.objects.get(pk=room_id))
            if operation == "weekly_create":
                from .weekly_routines import create_weekly_routine
                from django.utils import timezone
                from zoneinfo import ZoneInfo
                day = timezone.now().astimezone(ZoneInfo("Asia/Kathmandu")).date() + timedelta(days=7)
                values = {
                    "class_id": str(classroom_id), "room_id": str(room_id),
                    "label": "Concurrent weekly lesson", "subject": "Science",
                    "weekdays": [day.weekday()], "start_time": "10:00", "end_time": "11:00",
                    "effective_from": day.isoformat(), "enabled": True, "auto_prepare": False,
                }
                return create_weekly_routine(coordinator=issuer, institution=institution, values=values)["id"]
            raise AssertionError("Unknown configuration operation")
        except Exception as exc:
            if not signalled:
                ready.put_nowait(("error", f"{type(exc).__name__}: {exc}"))
            raise
        finally:
            connections["default"].close()

    def _compete_configuration(self, operation, *, room=None, member=None, lock_room=False):
        """Prove the wait, then acquire downstream authority locks in the holder."""
        ready = Queue(maxsize=1)
        with ThreadPoolExecutor(max_workers=1) as pool:
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SET LOCAL lock_timeout = '4000ms'")
                    cursor.execute("SELECT pg_backend_pid()")
                    holder_pid = cursor.fetchone()[0]
                if lock_room:
                    RoomDevice.objects.select_for_update().get(pk=room.pk)
                else:
                    Classroom.objects.select_for_update().get(pk=self.science.pk)
                future = pool.submit(
                    self._configuration_worker, operation, self.org.pk, self.coordinator.pk,
                    self.science.pk, room.pk if room else None, member.pk if member else None, ready,
                )
                signal, worker_pid = ready.get(timeout=8)
                self.assertEqual(signal, "ready", worker_pid)
                self.assertNotEqual(worker_pid, holder_pid)
                self.assertTrue(self._await_real_row_block(worker_pid, holder_pid),
                                "Configuration worker did not wait on the intended holder.")
                if room is not None and not lock_room:
                    RoomDevice.objects.select_for_update().get(pk=room.pk)
                Institution.objects.select_for_update().get(pk=self.org.pk)
            return future.result(timeout=12)

    def test_room_create_waits_for_class_before_institution(self):
        room_id = self._compete_configuration("create_room")
        self.assertEqual(list(RoomDevice.objects.get(pk=room_id).classrooms.values_list("pk", flat=True)),
                         [self.science.pk])

    def test_room_reassignment_waits_for_class_before_room_and_institution(self):
        from .room_services import create_room
        room = create_room(coordinator=self.coordinator, institution=self.org,
                           name="Initial room", class_ids=[str(self.management.pk)])
        self.assertEqual(self._compete_configuration("rename_room", room=room), str(room.pk))
        self.assertEqual(list(room.classrooms.values_list("pk", flat=True)), [self.science.pk])

    def test_class_assignment_waits_for_class_before_institution(self):
        member = InstitutionMembership.objects.get(institution=self.org, user=self.outsider)
        self.assertEqual(self._compete_configuration("assign", member=member), 201)
        self.assertTrue(ClassMembership.objects.filter(
            classroom=self.science, user=self.outsider, status=ClassMembership.Status.ACTIVE,
        ).exists())

    def test_weekly_creation_waits_for_room_before_institution(self):
        from .room_services import create_room
        from .models import WeeklyRoutine
        room = create_room(coordinator=self.coordinator, institution=self.org,
                           name="Weekly room", class_ids=[str(self.science.pk)])
        routine_id = self._compete_configuration("weekly_create", room=room, lock_room=True)
        self.assertTrue(WeeklyRoutine.objects.filter(pk=routine_id, room=room, classroom=self.science).exists())


    def test_materializer_defers_busy_room_and_serializes_conflicting_cross_class_occurrences(self):
        from datetime import time
        from django.utils import timezone
        from zoneinfo import ZoneInfo
        from .models import WeeklyRoutine
        from .room_services import create_room
        from .weekly_routines import ensure_weekly_day
        today = timezone.now().astimezone(ZoneInfo("Asia/Kathmandu")).date()
        room = create_room(coordinator=self.coordinator, institution=self.org,
                           name="Contended room", class_ids=[str(self.management.pk), str(self.science.pk)])
        # Model legacy/imported overlapping rules directly. Coordinator API
        # normally refuses these; the materializer must still fail safely.
        for classroom, label in ((self.management, "A"), (self.science, "B")):
            WeeklyRoutine.objects.create(classroom=classroom, room=room, label=label,
                weekdays=[today.weekday()], start_time=time(10), end_time=time(11),
                effective_from=today, created_by=self.coordinator)
        # Keep unrelated fixture shifts from masking the room conflict.
        ClassShift.objects.filter(classroom__in=[self.management, self.science]).update(status=ClassShift.Status.CANCELLED)
        ready = Queue(maxsize=1)
        with ThreadPoolExecutor(max_workers=1) as pool:
            with transaction.atomic():
                RoomDevice.objects.select_for_update().get(pk=room.pk)
                future = pool.submit(self._configuration_worker, "materialize",
                    self.org.pk, self.coordinator.pk, self.science.pk, room.pk, None, ready)
                signal, worker_pid = ready.get(timeout=8)
                self.assertEqual(signal, "ready", worker_pid)
                with connection.cursor() as cursor:
                    cursor.execute("SELECT pg_backend_pid()")
                    self.assertNotEqual(worker_pid, cursor.fetchone()[0])
                # NOWAIT must return without waiting for the holder to release.
                self.assertEqual(future.result(timeout=6), 0)
                self.assertFalse(ClassShift.objects.filter(weekly_routine__room=room).exists())
        self.assertEqual(ensure_weekly_day(room=room), 1)
        self.assertEqual(ensure_weekly_day(room=room), 0)
        self.assertEqual(ClassShift.objects.filter(weekly_routine__room=room, local_date=today).count(), 1)
