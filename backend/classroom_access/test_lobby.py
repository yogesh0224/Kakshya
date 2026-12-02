"""Phase 2A tests for restricted class lobby and roster-based shift activation.

QR approval activates a shift only. It never grants lesson, file or teacher
account permissions to the shared board.
"""
from datetime import date, datetime, timezone as utc_timezone, timedelta
from unittest.mock import patch

from django.core.cache import cache
from django.core.exceptions import PermissionDenied
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from authenticate.models import TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership
from operations.models import Institution, InstitutionMembership

from .models import ClassLobbySession, ClassShift, ShiftActivationChallenge
from .services import create_shift, issue_class_account
from .lobby_services import approve_shift_activation


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class ClassLobbyActivationTests(TestCase):
    def setUp(self):
        cache.clear()
        self.teacher = User.objects.create_user(
            username="shift-first-teacher", email="shift.teacher@example.test",
            display_name="Morning Teacher", password="Teacher-Password-71!",
        )
        self.other = User.objects.create_user(
            username="shift-other-teacher", email="shift.other@example.test",
            display_name="Other Teacher", password="Other-Password-71!",
        )
        self.coordinator = User.objects.create_user(
            username="shift-coordinator", email="shift.coordinator@example.test",
            password="Coordinator-Password-71!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        TeachingEntitlement.objects.create(user=self.other, enabled=True)
        self.org = Institution.objects.create(
            name="Two Shift College", code="TWO-SHIFT-COLLEGE",
            created_by=self.coordinator,
        )
        for user, role in (
            (self.coordinator, "coordinator"),
            (self.teacher, "teacher"),
            (self.other, "teacher"),
        ):
            InstitutionMembership.objects.create(
                institution=self.org, user=user, role=role,
            )
        self.management = Classroom.objects.create(
            organization=self.org, name="Management Morning",
            created_by=self.coordinator,
        )
        self.science = Classroom.objects.create(
            organization=self.org, name="Science Day",
            created_by=self.coordinator,
        )
        for klass in (self.management, self.science):
            for teacher in (self.teacher, self.other):
                ClassMembership.objects.create(
                    classroom=klass, user=teacher, role="teacher",
                )
        self.management_creds = issue_class_account(
            coordinator=self.coordinator, classroom=self.management,
        )
        self.science_creds = issue_class_account(
            coordinator=self.coordinator, classroom=self.science,
        )
        self.day = date(2026, 11, 8)
        # The shift is inside its activation window; no fixed teaching
        # period is necessary for the opening teacher.
        self.now = datetime(2026, 11, 8, 0, 55, tzinfo=utc_timezone.utc)
        self.shift = create_shift(
            coordinator=self.coordinator, classroom=self.management,
            label="Morning", local_date=self.day,
            opens_at=self.at(0, 45), closes_at=self.at(5, 25),
        )
        self.board = APIClient()
        self.phone = APIClient()
        self.phone.force_login(self.teacher)
        self.other_phone = APIClient()
        self.other_phone.force_login(self.other)

    @staticmethod
    def at(hour, minute=0):
        return datetime(2026, 11, 8, hour, minute, tzinfo=utc_timezone.utc)

    def login(self, client=None, creds=None):
        client = client or self.board
        creds = creds or self.management_creds
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            response = client.post(
                "/api/classroom-access/login/",
                {"login_name": creds["login_name"], "password": creds["password"]},
                format="json",
            )
        self.assertEqual(response.status_code, 200, getattr(response, "data", ""))
        self.assertIn("kakshya_class_lobby", client.cookies)
        self.assertTrue(client.cookies["kakshya_class_lobby"]["httponly"])
        return response

    def challenge(self):
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            response = self.board.post(
                f"/api/classroom-access/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )
        self.assertEqual(response.status_code, 201, getattr(response, "data", ""))
        return response.data["challenge"]

    def test_restricted_board_login_never_authenticates_a_teacher(self):
        self.login()
        for endpoint in (
            "/api/classes/",
            "/api/library/assets/",
            f"/api/classes/{self.management.pk}/teaching-sessions/active/",
        ):
            response = self.board.get(endpoint)
            self.assertIn(response.status_code, (401, 403), endpoint)
        self.assertEqual(ClassLobbySession.objects.count(), 1)
        # No Django sessionid issued for class-only identity.
        self.assertNotIn("sessionid", self.board.cookies)

    def test_class_login_clears_preexisting_personal_teacher_session_on_board(self):
        # A shared browser may have a human session from earlier use;
        # class-only mode must remove it, not merely hide its navigation.
        self.board.force_login(self.teacher)
        before = self.board.get("/api/classes/")
        self.assertEqual(before.status_code, 200)
        self.login()
        after = self.board.get("/api/classes/")
        self.assertIn(after.status_code, (401, 403))
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            lobby = self.board.get("/api/classroom-access/lobby/")
        self.assertEqual(lobby.status_code, 200)

    def test_class_login_rejects_wrong_password_and_separate_class_account(self):
        invalid = self.board.post(
            "/api/classroom-access/login/",
            {"login_name": self.management_creds["login_name"],
             "password": "wrong-password"}, format="json",
        )
        self.assertEqual(invalid.status_code, 401)
        self.assertNotIn("kakshya_class_lobby", self.board.cookies)
        self.login(creds=self.science_creds)
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            lobby = self.board.get("/api/classroom-access/lobby/")
        self.assertEqual(lobby.data["class_id"], str(self.science.pk))
        self.assertNotEqual(lobby.data["class_id"], str(self.management.pk))

    def test_unactivated_shift_hides_teacher_queue(self):
        self.login()
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            lobby = self.board.get("/api/classroom-access/lobby/")
        self.assertEqual(lobby.status_code, 200)
        self.assertEqual(len(lobby.data["shifts"]), 1)
        self.assertEqual(lobby.data["shifts"][0]["status"], "planned")
        self.assertNotIn("remaining_periods", lobby.data["shifts"][0])

    def test_qr_requires_personal_teacher_confirmation_then_is_one_use(self):
        self.login()
        challenge = self.challenge()
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            preview = self.phone.post(
                "/api/classroom-access/activation/preview/",
                {"challenge": challenge}, format="json",
            )
            not_confirmed = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": challenge, "confirm": False}, format="json",
            )
            accepted = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": challenge, "confirm": True}, format="json",
            )
            replay = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": challenge, "confirm": True}, format="json",
            )
            lobby = self.board.get("/api/classroom-access/lobby/")
        self.assertEqual(preview.status_code, 200, preview.data)
        self.assertEqual(preview.data["class_name"], "Management Morning")
        self.assertTrue(preview.data["confirmation_required"])
        self.assertEqual(not_confirmed.status_code, 400)
        self.assertEqual(
            not_confirmed.data["detail"],
            "Explicit teacher confirmation is required.",
        )
        self.assertEqual(not_confirmed["Cache-Control"], "private, no-store")
        self.assertEqual(accepted.status_code, 200, accepted.data)
        self.assertEqual(accepted.data["teaching_unlocked"], False)
        for key in ("shift_id", "class_id", "institution_id", "teacher_id"):
            self.assertEqual(accepted.data[key], preview.data[key])
        self.assertEqual(accepted.data["teacher_id"], str(self.teacher.pk))
        self.assertEqual(replay.status_code, 403)
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.status, ClassShift.Status.ACTIVE)
        self.assertEqual(self.shift.activated_by_id, self.teacher.id)
        self.assertEqual(lobby.data["shifts"][0]["status"], "active")
        self.assertNotIn("remaining_periods", lobby.data["shifts"][0])
        self.assertEqual(ShiftActivationChallenge.objects.count(), 1)

    def test_any_assigned_teacher_can_open_a_shift_without_periods(self):
        self.login()
        challenge = self.challenge()
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            preview = self.other_phone.post(
                "/api/classroom-access/activation/preview/",
                {"challenge": challenge}, format="json",
            )
            approved = self.other_phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": challenge, "confirm": True}, format="json",
            )
        self.assertEqual(preview.status_code, 200, preview.data)
        self.assertNotIn("first_subject", preview.data)
        self.assertEqual(preview.data["teacher_name"], "Other Teacher")
        self.assertEqual(approved.status_code, 200, approved.data)
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.activated_by_id, self.other.id)
        self.assertFalse(approved.data["teaching_unlocked"])

    def test_unassigned_teacher_and_class_lobby_cannot_approve(self):
        self.login()
        outsider = User.objects.create_user(
            username="unassigned-shift-teacher", password="Never-Approved-71!",
        )
        TeachingEntitlement.objects.create(user=outsider, enabled=True)
        InstitutionMembership.objects.create(
            institution=self.org, user=outsider, role="teacher",
        )
        phone = APIClient()
        phone.force_login(outsider)
        challenge = self.challenge()
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            rejected = phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": challenge, "confirm": True}, format="json",
            )
            anonymous = self.board.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": challenge, "confirm": True}, format="json",
            )
        self.assertEqual(rejected.status_code, 403)
        self.assertIn(anonymous.status_code, (401, 403))
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.status, ClassShift.Status.PLANNED)

    def test_qr_can_be_issued_late_but_not_after_shift_close(self):
        self.login()
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.shift.closes_at - timedelta(minutes=10)):
            accepted = self.board.post(
                f"/api/classroom-access/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )
        self.assertEqual(accepted.status_code, 201, accepted.data)
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.shift.closes_at):
            rejected = self.board.post(
                f"/api/classroom-access/shifts/{self.shift.pk}/activation-challenge/",
                {}, format="json",
            )
        self.assertEqual(rejected.status_code, 403)

    def test_qr_expiry_and_replay_after_class_password_rotation(self):
        self.login()
        challenge = self.challenge()
        with patch(
            "classroom_access.lobby_services.timezone.now",
            return_value=self.now + timedelta(seconds=91),
        ):
            expired = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": challenge, "confirm": True}, format="json",
            )
        self.assertEqual(expired.status_code, 403)

        issue_class_account(
            coordinator=self.coordinator, classroom=self.management,
        )
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            rotated = self.board.get("/api/classroom-access/lobby/")
            denied = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": challenge, "confirm": True}, format="json",
            )
        self.assertEqual(rotated.status_code, 403)
        self.assertEqual(denied.status_code, 403)

    def test_logout_invalidates_lobby_and_unconsumed_qr(self):
        self.login()
        challenge = self.challenge()
        token = self.board.cookies["kakshya_class_lobby"].value
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            result = self.board.post("/api/classroom-access/logout/", {}, format="json")
        self.assertEqual(result.status_code, 200)
        self.assertTrue(result.data["signed_out"])
        self.assertEqual(ClassLobbySession.objects.filter(revoked_at__isnull=False).count(), 1)
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            refused = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": challenge, "confirm": True}, format="json",
            )
        self.assertEqual(refused.status_code, 403)
        self.assertNotEqual(self.board.cookies["kakshya_class_lobby"].value, token)

    def test_class_lobby_cannot_create_qr_for_another_class(self):
        self.login()
        other_shift = create_shift(
            coordinator=self.coordinator, classroom=self.science,
            label="Day", local_date=self.day,
            opens_at=self.at(6), closes_at=self.at(11, 30),
        )
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            result = self.board.post(
                f"/api/classroom-access/shifts/{other_shift.pk}/activation-challenge/",
                {}, format="json",
            )
        self.assertEqual(result.status_code, 404)

    def test_csrf_is_required_even_without_django_user_login(self):
        csrf_board = APIClient(enforce_csrf_checks=True)
        csrf = csrf_board.get("/api/classroom-access/csrf/")
        self.assertEqual(csrf.status_code, 200)
        missing_token = csrf_board.post(
            "/api/classroom-access/login/",
            {"login_name": self.management_creds["login_name"],
             "password": self.management_creds["password"]},
            format="json",
        )
        self.assertEqual(missing_token.status_code, 403)
        with_token = csrf_board.post(
            "/api/classroom-access/login/",
            {"login_name": self.management_creds["login_name"],
             "password": self.management_creds["password"]},
            format="json",
            HTTP_X_CSRFTOKEN=csrf.data["csrfToken"],
        )
        self.assertEqual(with_token.status_code, 200, getattr(with_token, "data", ""))

    def test_teacher_activation_preview_limits_repeated_challenge_lookups(self):
        self.login()
        challenge = self.challenge()
        # A valid challenge remains unconsumed; the limit applies to requests
        # from a single signed-in teacher regardless of payload contents.
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            for _ in range(30):
                response = self.phone.post(
                    "/api/classroom-access/activation/preview/",
                    {"challenge": challenge}, format="json",
                )
                self.assertEqual(response.status_code, 200, response.data)
            denied = self.phone.post(
                "/api/classroom-access/activation/preview/",
                {"challenge": challenge}, format="json",
            )
            # A different teacher sharing the school network is not blocked.
            other = self.other_phone.post(
                "/api/classroom-access/activation/preview/",
                {"challenge": challenge}, format="json",
            )
        self.assertEqual(denied.status_code, 429)
        self.assertEqual(other.status_code, 200, other.data)
        self.assertEqual(
            ShiftActivationChallenge.objects.filter(
                shift=self.shift, consumed_at__isnull=True,
            ).count(), 1,
        )

    def test_teacher_activation_approval_limits_rejected_confirmations(self):
        self.login()
        challenge = self.challenge()
        with patch("classroom_access.lobby_services.timezone.now", return_value=self.now):
            for _ in range(12):
                response = self.phone.post(
                    "/api/classroom-access/activation/approve/",
                    {"challenge": challenge, "confirm": False}, format="json",
                )
                self.assertEqual(response.status_code, 400, response.data)
            denied = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": challenge, "confirm": False}, format="json",
            )
        self.assertEqual(denied.status_code, 429)
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.status, ClassShift.Status.PLANNED)

    def test_teacher_activation_preview_requires_csrf_with_real_session(self):
        self.login()
        challenge = self.challenge()
        protected = APIClient(enforce_csrf_checks=True)
        protected.force_login(self.teacher)
        for endpoint, payload in (
            ("/api/classroom-access/activation/preview/", {"challenge": challenge}),
            ("/api/classroom-access/activation/approve/",
             {"challenge": challenge, "confirm": True}),
        ):
            response = protected.post(endpoint, payload, format="json")
            self.assertEqual(response.status_code, 403)

    @override_settings(KAKSHYA_CLASSROOM_LOBBY_ENABLED=False)
    def test_lobby_is_off_by_default(self):
        denied = self.board.post(
            "/api/classroom-access/login/",
            {"login_name": self.management_creds["login_name"],
             "password": self.management_creds["password"]},
            format="json",
        )
        self.assertEqual(denied.status_code, 404)

    def test_stale_teacher_instance_cannot_approve_after_suspension(self):
        self.login()
        challenge = self.challenge()
        User.objects.filter(pk=self.teacher.pk).update(is_active=False)
        self.assertTrue(self.teacher.is_active)
        with self.assertRaises(PermissionDenied):
            approve_shift_activation(
                challenge_token=challenge, teacher=self.teacher,
                confirmed=True, now=self.now,
            )
        self.shift.refresh_from_db()
        self.assertEqual(self.shift.status, ClassShift.Status.PLANNED)
        self.assertFalse(ShiftActivationChallenge.objects.filter(
            shift=self.shift, consumed_at__isnull=False,
        ).exists())
