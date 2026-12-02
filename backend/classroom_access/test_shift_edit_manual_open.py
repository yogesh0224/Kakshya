"""Regressions for safe planned-shift edits and QR-free personal approval.

Run only with an isolated disposable test DB. Never point Django's test runner
at the owner's existing PostgreSQL without checking TEST database isolation.
"""
from datetime import timedelta
from unittest.mock import patch
from zoneinfo import ZoneInfo

from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from authenticate.models import TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership
from operations.models import Institution, InstitutionMembership

from .models import ClassShift, TeachingPeriod
from .services import create_shift, issue_class_account


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class ShiftEditAndManualOpenTests(TestCase):
    def setUp(self):
        cache.clear()
        self.coordinator = User.objects.create_user(
            username="shift-edit-manager", email="shift-edit-manager@example.test", password="Manager-Test-28!",
        )
        self.teacher = User.objects.create_user(
            username="shift-edit-teacher", email="shift-edit-teacher@example.test", password="Teacher-Test-28!",
        )
        self.outsider = User.objects.create_user(
            username="shift-edit-outsider", email="shift-edit-outsider@example.test", password="Outsider-Test-28!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        TeachingEntitlement.objects.create(user=self.outsider, enabled=True)
        self.institution = Institution.objects.create(
            name="Shift Edit Academy", code="SHIFT-EDIT-ACADEMY",
            created_by=self.coordinator,
        )
        for user, role in (
            (self.coordinator, "coordinator"),
            (self.teacher, "teacher"),
        ):
            InstitutionMembership.objects.create(
                institution=self.institution, user=user, role=role,
            )
        self.klass = Classroom.objects.create(
            organization=self.institution, name="Grade 9",
            created_by=self.coordinator,
        )
        ClassMembership.objects.create(
            classroom=self.klass, user=self.teacher, role="teacher",
        )
        # Patching classroom_access.lobby_services.timezone.now also patches
        # Django's shared timezone module, including session expiry checks.
        # Keep virtual opening near real time so the separately authenticated
        # teacher session remains valid (minimum configured TTL is 15 minutes).
        self.start = (timezone.now() + timedelta(minutes=8)).replace(
            second=0, microsecond=0,
        )
        self.end = self.start + timedelta(hours=4)
        local_date = self.start.astimezone(ZoneInfo("Asia/Kathmandu")).date()
        self.shift = create_shift(
            coordinator=self.coordinator, classroom=self.klass,
            label="Morning", local_date=local_date,
            opens_at=self.start, closes_at=self.end,
        )
        self.manager = APIClient()
        self.manager.force_login(self.coordinator)
        self.phone = APIClient()
        self.phone.force_login(self.teacher)
        self.outside_phone = APIClient()
        self.outside_phone.force_login(self.outsider)
        self.board = APIClient()

    def url(self):
        return (
            f"/api/institutions/{self.institution.pk}/classes/{self.klass.pk}/"
            f"class-shifts/{self.shift.pk}/"
        )

    def payload(self, start=None, end=None, label="Changed shift", revision=0):
        start = start or self.start
        end = end or self.end
        return {
            "label": label,
            "local_date": start.astimezone(ZoneInfo("Asia/Kathmandu")).date().isoformat(),
            "opens_at": start.isoformat(),
            "closes_at": end.isoformat(),
            "revision": revision,
        }

    def test_coordinator_can_cancel_future_shift_without_deleting_history(self):
        response = self.manager.delete(
            self.url(), {"revision": 0}, format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data["cancelled"])
        self.assertFalse(response.data["deleted"])
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.status, ClassShift.Status.CANCELLED)
        self.assertEqual(self.shift.revision, 1)
        self.assertTrue(ClassShift.objects.filter(pk=self.shift.pk).exists())
        self.assertEqual(
            self.manager.patch(self.url(), self.payload(revision=1),
                               format="json").status_code, 400,
        )

    def test_cancelling_an_open_or_started_shift_is_refused(self):
        self.shift.status = ClassShift.Status.ACTIVE
        self.shift.save(update_fields=["status"])
        denied = self.manager.delete(
            self.url(), {"revision": 0}, format="json",
        )
        self.assertEqual(denied.status_code, 400, denied.data)
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.status, ClassShift.Status.ACTIVE)

        self.shift.status = ClassShift.Status.PLANNED
        self.shift.save(update_fields=["status"])
        with patch("classroom_access.services.timezone.now",
                   return_value=self.start + timedelta(seconds=1)):
            late = self.manager.delete(
                self.url(), {"revision": 0}, format="json",
            )
        self.assertEqual(late.status_code, 400, late.data)
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.status, ClassShift.Status.PLANNED)

    def test_shift_cancel_requires_coordinator_and_current_revision(self):
        outdated = self.manager.delete(
            self.url(), {"revision": 17}, format="json",
        )
        self.assertEqual(outdated.status_code, 400, outdated.data)
        teacher = APIClient()
        teacher.force_login(self.teacher)
        forbidden = teacher.delete(
            self.url(), {"revision": 0}, format="json",
        )
        self.assertEqual(forbidden.status_code, 403, forbidden.data)
        self.assertEqual(ClassShift.objects.get(pk=self.shift.pk).status,
                         ClassShift.Status.PLANNED)

    def test_coordinator_can_edit_name_date_and_times_before_start(self):
        moved = self.start + timedelta(days=1, minutes=20)
        changed = self.manager.patch(
            self.url(), self.payload(moved, moved + timedelta(hours=3)),
            format="json",
        )
        self.assertEqual(changed.status_code, 200, changed.data)
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.label, "Changed shift")
        self.assertEqual(self.shift.opens_at, moved)
        self.assertEqual(self.shift.revision, 1)
        self.assertEqual(self.shift.local_date,
                         moved.astimezone(ZoneInfo("Asia/Kathmandu")).date())

    def test_overlap_and_stale_editor_are_rejected_without_mutation(self):
        create_shift(
            coordinator=self.coordinator, classroom=self.klass,
            label="Later",
            local_date=(self.end + timedelta(minutes=10)).astimezone(
                ZoneInfo("Asia/Kathmandu")
            ).date(),
            opens_at=self.end + timedelta(minutes=10),
            closes_at=self.end + timedelta(hours=2),
        )
        collision = self.manager.patch(
            self.url(), self.payload(self.start, self.end + timedelta(minutes=20)),
            format="json",
        )
        self.assertEqual(collision.status_code, 400)
        change = self.manager.patch(
            self.url(), self.payload(), format="json",
        )
        self.assertEqual(change.status_code, 200)
        stale = self.manager.patch(
            self.url(), self.payload(label="Stale"), format="json",
        )
        self.assertEqual(stale.status_code, 400)
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.label, "Changed shift")

    def test_active_or_already_started_shift_is_not_editable(self):
        self.shift.status = ClassShift.Status.ACTIVE
        self.shift.save(update_fields=["status"])
        result = self.manager.patch(
            self.url(), self.payload(), format="json",
        )
        self.assertEqual(result.status_code, 400)

        self.shift.status = ClassShift.Status.PLANNED
        self.shift.opens_at = timezone.now() - timedelta(minutes=5)
        self.shift.save(update_fields=["status", "opens_at"])
        result = self.manager.patch(
            self.url(), self.payload(), format="json",
        )
        self.assertEqual(result.status_code, 400)

    def test_existing_periods_cannot_be_stranded_by_edit(self):
        TeachingPeriod.objects.create(
            shift=self.shift, teacher=self.teacher, position=1,
            subject="Science",
            scheduled_start_at=self.start + timedelta(minutes=20),
            scheduled_end_at=self.start + timedelta(minutes=80),
            effective_start_at=self.start + timedelta(minutes=20),
            effective_end_at=self.start + timedelta(minutes=80),
        )
        result = self.manager.patch(
            self.url(), self.payload(self.start + timedelta(minutes=30)),
            format="json",
        )
        self.assertEqual(result.status_code, 400)
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.opens_at, self.start)

    def test_non_coordinator_cannot_change_shift(self):
        result = self.phone.patch(self.url(), self.payload(), format="json")
        self.assertEqual(result.status_code, 403)

    def opening_code(self):
        credentials = issue_class_account(
            coordinator=self.coordinator, classroom=self.klass,
        )
        opening_now = self.start + timedelta(minutes=1)
        with patch("classroom_access.lobby_services.timezone.now", return_value=opening_now):
            signed_in = self.board.post(
                "/api/classroom-access/login/",
                {"login_name": credentials["login_name"], "password": credentials["password"]},
                format="json",
            )
            self.assertEqual(signed_in.status_code, 200, signed_in.data)
            response = self.board.post(
                f"/api/classroom-access/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )
            # An error from an expired personal session must not make a
            # negative authorization test appear to pass.
            authenticated = self.phone.get("/api/auth/me/")
            self.assertEqual(authenticated.status_code, 200, authenticated.data)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(len(response.data["manual_code"]), 14)
        self.assertEqual(len(response.data["challenge"]) >= 32, True)
        self.assertEqual(response["Cache-Control"], "private, no-store")
        return response.data, opening_now

    def test_edit_invalidates_outstanding_manual_and_qr_challenges(self):
        credentials = issue_class_account(
            coordinator=self.coordinator, classroom=self.klass,
        )
        opening_now = self.start - timedelta(minutes=10)
        with patch("classroom_access.lobby_services.timezone.now", return_value=opening_now):
            login = self.board.post(
                "/api/classroom-access/login/",
                {"login_name": credentials["login_name"], "password": credentials["password"]},
                format="json",
            )
            self.assertEqual(login.status_code, 200)
            issued = self.board.post(
                f"/api/classroom-access/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )
            self.assertEqual(issued.status_code, 201)
        edited = self.manager.patch(
            self.url(),
            self.payload(self.start + timedelta(minutes=5), self.end),
            format="json",
        )
        self.assertEqual(edited.status_code, 200, edited.data)
        with patch("classroom_access.lobby_services.timezone.now", return_value=opening_now):
            authenticated = self.phone.get("/api/auth/me/")
            self.assertEqual(authenticated.status_code, 200, authenticated.data)
            old_code = self.phone.post(
                "/api/classroom-access/activation/manual-code/",
                {"code": issued.data["manual_code"]}, format="json",
            )
            self.assertEqual(old_code.status_code, 403)
            old_qr = self.phone.post(
                "/api/classroom-access/activation/preview/",
                {"challenge": issued.data["challenge"]}, format="json",
            )
            self.assertEqual(old_qr.status_code, 403)

    def test_manual_code_requires_personal_teacher_and_explicit_approval(self):
        issued, now = self.opening_code()
        address = "/api/classroom-access/activation/manual-code/"
        with patch("classroom_access.lobby_services.timezone.now", return_value=now):
            outsider_authenticated = self.outside_phone.get("/api/auth/me/")
            self.assertEqual(outsider_authenticated.status_code, 200, outsider_authenticated.data)
            denied = self.outside_phone.post(
                address, {"code": issued["manual_code"]}, format="json",
            )
            self.assertEqual(denied.status_code, 403)
            unauthenticated = APIClient().post(
                address, {"code": issued["manual_code"]}, format="json",
            )
            self.assertIn(unauthenticated.status_code, (401, 403))
            resolved = self.phone.post(
                address, {"code": issued["manual_code"].lower()}, format="json",
            )
            self.assertEqual(resolved.status_code, 200, resolved.data)
            self.assertEqual(resolved.data["challenge"], issued["challenge"])
            preview = self.phone.post(
                "/api/classroom-access/activation/preview/",
                {"challenge": resolved.data["challenge"]}, format="json",
            )
            self.assertEqual(preview.status_code, 200, preview.data)
            approved = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": resolved.data["challenge"], "confirm": True}, format="json",
            )
            self.assertEqual(approved.status_code, 200, approved.data)
            self.assertFalse(approved.data["teaching_unlocked"])
            replay = self.phone.post(
                address, {"code": issued["manual_code"]}, format="json",
            )
            self.assertEqual(replay.status_code, 403)

    def test_manual_code_is_replaced_and_expires_with_original_challenge(self):
        issued, now = self.opening_code()
        with patch("classroom_access.lobby_services.timezone.now", return_value=now):
            newer = self.board.post(
                f"/api/classroom-access/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )
            self.assertEqual(newer.status_code, 201)
            stale = self.phone.post(
                "/api/classroom-access/activation/manual-code/",
                {"code": issued["manual_code"]}, format="json",
            )
            self.assertEqual(stale.status_code, 403)
        with patch("classroom_access.lobby_services.timezone.now",
                   return_value=now + timedelta(seconds=91)):
            expired = self.phone.post(
                "/api/classroom-access/activation/manual-code/",
                {"code": newer.data["manual_code"]}, format="json",
            )
            self.assertEqual(expired.status_code, 403)


    def test_one_off_creation_refuses_overlap_across_local_midnight(self):
        from django.core.exceptions import ValidationError
        zone = ZoneInfo("Asia/Kathmandu")
        start = (self.start.astimezone(zone) + timedelta(days=3)).replace(hour=23, minute=30)
        create_shift(coordinator=self.coordinator, classroom=self.klass,
                     label="Overnight", local_date=start.date(), opens_at=start,
                     closes_at=start + timedelta(hours=2))
        other = start + timedelta(hours=1)
        with self.assertRaises(ValidationError):
            create_shift(coordinator=self.coordinator, classroom=self.klass,
                         label="Overlap next date", local_date=other.date(), opens_at=other,
                         closes_at=other + timedelta(hours=2))

    def test_one_off_cancel_rechecks_coordinator_under_institution_lock(self):
        from django.core.exceptions import PermissionDenied
        from .services import cancel_shift
        original = Institution.objects.select_for_update

        def revoke_then_lock(*args, **kwargs):
            InstitutionMembership.objects.filter(
                institution=self.institution, user=self.coordinator,
            ).update(active=False)
            return original(*args, **kwargs)

        # Deterministic seam, not a real two-connection test.
        with patch.object(Institution.objects, "select_for_update", side_effect=revoke_then_lock):
            with self.assertRaises(PermissionDenied):
                cancel_shift(coordinator=self.coordinator, shift=self.shift,
                             expected_revision=0, now=self.start - timedelta(minutes=1))
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.status, ClassShift.Status.PLANNED)
        self.assertEqual(self.shift.revision, 0)
