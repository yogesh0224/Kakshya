"""Deterministic PIN lock-order regression tests.

Simulates an authority/account change at lock acquisition. These tests check
the post-lock authorization contract but DO NOT prove concurrent PostgreSQL
workers are deadlock-free. Use a separate isolated database for Django tests.
"""
from datetime import timedelta
from unittest.mock import patch

from django.core.exceptions import PermissionDenied
from django.test import TestCase, override_settings

from authenticate.models import User
from operations.models import Institution, InstitutionMembership
from teaching.models import TeachingSession

from .models import (
    ClassAccount, ClassLobbySession, ClassShift,
    InstitutionDailyClassPin, ShiftTeachingState, TeacherDailyPin,
)
from .services import issue_teacher_daily_pin, revoke_teacher_daily_pin
from .teaching_services import claim_shift_teacher, issue_shared_pin, revoke_shared_pin
from .test_room_pairing import RoomBoardPairingTests


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class DailyPinRevocationLockOrderTests(TestCase):
    def setUp(self):
        RoomBoardPairingTests.setUp(self)

    def at_institution_lock(self, change):
        """Inject a committed-before-lock-equivalent change for one request.

        In this same-transaction simulation the test change is rolled back if
        the service raises. Separate-connection PostgreSQL tests are still
        necessary to verify real worker contention and possible deadlocks.
        """
        original = Institution.objects.select_for_update

        def intercept(*args, **kwargs):
            change()
            return original(*args, **kwargs)

        return patch.object(
            Institution.objects, "select_for_update", side_effect=intercept,
        )

    def revoke_issuer(self):
        InstitutionMembership.objects.filter(
            institution=self.org, user=self.coordinator,
        ).update(active=False)

    def disable_issuer(self):
        User.objects.filter(pk=self.coordinator.pk).update(is_active=False)

    def disable_teacher(self):
        User.objects.filter(pk=self.teacher.pk).update(is_active=False)

    def test_disabled_coordinator_cannot_issue_teacher_pin_after_lock(self):
        with self.at_institution_lock(self.disable_issuer):
            with self.assertRaises(PermissionDenied):
                issue_teacher_daily_pin(
                    coordinator=self.coordinator, institution=self.org,
                    teacher=self.teacher, on_date=self.shift.local_date,
                )
        self.assertFalse(TeacherDailyPin.objects.filter(
            institution=self.org, teacher=self.teacher,
        ).exists())

    def test_disabled_teacher_cannot_issue_self_service_pin_after_lock(self):
        from django.core.exceptions import ValidationError

        with self.at_institution_lock(self.disable_teacher):
            with self.assertRaises(ValidationError):
                issue_teacher_daily_pin(
                    coordinator=self.teacher, institution=self.org,
                    teacher=self.teacher, on_date=self.shift.local_date,
                    self_service=True,
                )
        self.assertFalse(TeacherDailyPin.objects.filter(
            institution=self.org, teacher=self.teacher,
        ).exists())

    def test_coordinator_cannot_issue_teacher_pin_after_concurrent_revocation(self):
        with self.at_institution_lock(self.revoke_issuer):
            with self.assertRaises(PermissionDenied):
                issue_teacher_daily_pin(
                    coordinator=self.coordinator, institution=self.org,
                    teacher=self.teacher, on_date=self.shift.local_date,
                )
        self.assertFalse(TeacherDailyPin.objects.filter(
            institution=self.org, teacher=self.teacher,
        ).exists())

    def test_coordinator_cannot_revoke_teacher_pin_after_concurrent_revocation(self):
        original = issue_teacher_daily_pin(
            coordinator=self.teacher, institution=self.org,
            teacher=self.teacher, on_date=self.shift.local_date,
            self_service=True,
        )
        self.assertEqual(len(original["pin"]), 4)
        with self.at_institution_lock(self.revoke_issuer):
            with self.assertRaises(PermissionDenied):
                revoke_teacher_daily_pin(
                    coordinator=self.coordinator, institution=self.org,
                    teacher=self.teacher, on_date=self.shift.local_date,
                )
        record = TeacherDailyPin.objects.get(
            institution=self.org, teacher=self.teacher,
            local_date=self.shift.local_date,
        )
        self.assertIsNone(record.revoked_at)
        self.assertEqual(record.generation, 1)

    def test_coordinator_cannot_issue_or_revoke_shared_pin_after_revocation(self):
        with self.at_institution_lock(self.revoke_issuer):
            with self.assertRaises(PermissionDenied):
                issue_shared_pin(coordinator=self.coordinator, institution=self.org)
        self.assertFalse(InstitutionDailyClassPin.objects.filter(
            institution=self.org,
        ).exists())

        issued = issue_shared_pin(coordinator=self.coordinator, institution=self.org)
        self.assertEqual(len(issued["pin"]), 4)
        with self.at_institution_lock(self.revoke_issuer):
            with self.assertRaises(PermissionDenied):
                revoke_shared_pin(coordinator=self.coordinator, institution=self.org)
        record = InstitutionDailyClassPin.objects.get(institution=self.org)
        self.assertIsNone(record.revoked_at)
        self.assertEqual(record.generation, 1)

    def test_disabled_teacher_cannot_claim_board_using_stale_user_instance(self):
        code = issue_teacher_daily_pin(
            coordinator=self.teacher, institution=self.org,
            teacher=self.teacher, on_date=self.shift.local_date,
            self_service=True,
        )["pin"]
        self.shift.status = ClassShift.Status.ACTIVE
        self.shift.save(update_fields=["status"])
        class_account = ClassAccount.objects.create(
            classroom=self.management,
            login_name="lock-test-board-class",
            password_hash="not-a-login-for-this-service-test",
        )
        lobby = ClassLobbySession.objects.create(
            class_account=class_account,
            token_digest="c" * 64,
            account_generation=class_account.generation,
            expires_at=self.now + timedelta(hours=2),
        )
        state = ShiftTeachingState.objects.create(
            shift=self.shift, lobby_session=lobby,
        )

        # The service has already loaded an active User. Simulate an
        # administrator disabling it while claim waits on the institution row.
        # The class/institution memberships remain active throughout.
        with patch("classroom_access.teaching_services._require_board_binding"):
            with self.at_institution_lock(self.disable_teacher):
                with self.assertRaises(PermissionDenied):
                    claim_shift_teacher(
                        shift=self.shift, teacher_id=str(self.teacher.pk),
                        pin=code, lobby_session=lobby, now=self.now,
                    )
        state.refresh_from_db()
        self.assertIsNone(state.current_teacher_id)
        self.assertFalse(TeachingSession.objects.filter(
            classroom=self.management, started_by=self.teacher,
            status=TeachingSession.Status.ACTIVE,
        ).exists())



    def test_pin_waiting_on_institution_lock_cannot_start_after_shift_closes(self):
        code = issue_teacher_daily_pin(
            coordinator=self.teacher, institution=self.org,
            teacher=self.teacher, on_date=self.shift.local_date, self_service=True,
        )["pin"]
        self.shift.status = ClassShift.Status.ACTIVE
        self.shift.save(update_fields=["status"])
        account = ClassAccount.objects.create(
            classroom=self.management, login_name="decision-time-board",
            password_hash="not-a-login-for-this-service-test",
        )
        lobby = ClassLobbySession.objects.create(
            class_account=account, token_digest="d" * 64,
            account_generation=account.generation,
            expires_at=self.shift.closes_at + timedelta(hours=1),
        )
        state = ShiftTeachingState.objects.create(shift=self.shift, lobby_session=lobby)
        clock = [self.shift.closes_at - timedelta(seconds=1)]
        with patch("classroom_access.teaching_services.timezone.now", side_effect=lambda: clock[0]):
            with self.at_institution_lock(lambda: clock.__setitem__(0, self.shift.closes_at)):
                with self.assertRaisesMessage(PermissionDenied, "outside the class shift"):
                    claim_shift_teacher(
                        shift=self.shift, teacher_id=str(self.teacher.pk),
                        pin=code, lobby_session=lobby,
                    )
        state.refresh_from_db()
        self.assertIsNone(state.current_teacher_id)
        self.assertEqual(state.failed_attempts, 0)
        self.assertFalse(TeachingSession.objects.filter(classroom=self.management).exists())
        from .models import ShiftTeacherPinUse
        self.assertFalse(ShiftTeacherPinUse.objects.filter(shift=self.shift).exists())

    def test_pin_waiting_on_institution_lock_cannot_use_expired_board_cookie(self):
        code = issue_teacher_daily_pin(
            coordinator=self.teacher, institution=self.org,
            teacher=self.teacher, on_date=self.shift.local_date, self_service=True,
        )["pin"]
        self.shift.status = ClassShift.Status.ACTIVE
        self.shift.save(update_fields=["status"])
        account = ClassAccount.objects.create(
            classroom=self.management, login_name="decision-time-expiry",
            password_hash="not-a-login-for-this-service-test",
        )
        expires = self.now + timedelta(seconds=1)
        lobby = ClassLobbySession.objects.create(
            class_account=account, token_digest="e" * 64,
            account_generation=account.generation, expires_at=expires,
        )
        state = ShiftTeachingState.objects.create(shift=self.shift, lobby_session=lobby)
        clock = [self.now]
        with patch("classroom_access.teaching_services.timezone.now", side_effect=lambda: clock[0]):
            with self.at_institution_lock(lambda: clock.__setitem__(0, expires)):
                with self.assertRaisesMessage(PermissionDenied, "session has expired"):
                    claim_shift_teacher(
                        shift=self.shift, teacher_id=str(self.teacher.pk),
                        pin=code, lobby_session=lobby,
                    )
        state.refresh_from_db()
        self.assertIsNone(state.current_teacher_id)
        self.assertFalse(TeachingSession.objects.filter(classroom=self.management).exists())


    def test_pin_claim_requires_exactly_one_board_session(self):
        with self.assertRaisesMessage(PermissionDenied, "Exactly one valid board session"):
            claim_shift_teacher(shift=self.shift, teacher_id=str(self.teacher.pk), pin="0000")
        with self.assertRaisesMessage(PermissionDenied, "Exactly one valid board session"):
            claim_shift_teacher(
                shift=self.shift, teacher_id=str(self.teacher.pk), pin="0000",
                room_session=object(), lobby_session=object(),
            )
        self.assertFalse(ShiftTeachingState.objects.filter(shift=self.shift).exists())
