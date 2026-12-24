from concurrent.futures import ThreadPoolExecutor
from threading import Barrier, Event
from unittest.mock import patch
from django.db import connections, transaction
from django.test import TransactionTestCase, skipUnlessDBFeature
from datetime import timedelta
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase
from authenticate.models import User, TeachingEntitlement
from classrooms.models import Classroom, ClassMembership, Resource
from operations.models import Institution
from teaching.models import ClassMemory, TeachingSession
from .models import IndependentBoardPass
from .independent import ROOT


class IndependentTests(APITestCase):
    def setUp(self):
        self.teacher = User.objects.create_user(username="teacher")
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        self.room = Classroom.objects.create(name="Software", created_by=self.teacher)
        ClassMembership.objects.create(classroom=self.room, user=self.teacher, role="teacher")
        self.client.force_login(self.teacher)
        self.board = APIClient()
        self.url = f"/api/classes/{self.room.pk}/board-pin/"
        self.claim = ROOT + "claim/"

    def connect(self):
        issued = self.client.post(self.url, {}, format="json")
        self.assertEqual(issued.status_code, 200, issued.data)
        pin = issued.data["pin"]
        result = self.board.post(self.claim, {"pin": pin}, format="json")
        self.assertEqual(result.status_code, 200, result.data)
        self.assertIsNone(IndependentBoardPass.objects.get().pin_digest)
        self.assertNotIn("_auth_user_id", self.board.session)
        self.assertEqual(APIClient().post(self.claim, {"pin": pin}).status_code, 403)
        return ROOT + result.data["id"] + "/teaching/"

    def test_scope_save_and_finish(self):
        root = self.connect()
        for room in (self.room, Classroom.objects.create(name="Other", created_by=self.teacher)):
            Resource.objects.create(classroom=room, uploaded_by=self.teacher, name=room.name,
                                    kind="link", source_url="https://example.org", visibility="class-visible")
        materials = root + "materials/"
        self.assertEqual(APIClient().get(materials).status_code, 403)
        self.assertEqual([r["name"] for r in self.board.get(materials).data["materials"]], ["Software"])
        url = root + "memory/"
        lesson = self.board.get(url).data
        body = {"expected_revision": 0, "expected_session_id": lesson["session_id"],
                "snapshot": {"boards": lesson["boards"], "pages": [], "stage": lesson["stage"],
                             "visits": [{"kind": "whiteboard", "id": "board-1"}]}}
        result = self.board.post(url, body, format="json")
        self.assertEqual(result.status_code, 200, result.data)
        body["expected_revision"] = 1
        body["snapshot"]["finish_attempt_id"] = "a" * 32
        self.assertTrue(self.board.post(url + "finish/", body, format="json").data["ended"])
        self.assertEqual(ClassMemory.objects.count(), 1)
        self.assertEqual(self.board.get(materials).status_code, 403)

    def test_replacement_expiry_and_remote_close(self):
        old = self.client.post(self.url).data
        root = self.connect()
        self.assertEqual(APIClient().post(self.claim, {"pin": old["pin"]}).status_code, 403)
        self.assertEqual(self.client.delete(self.url, {"id": old["id"]}, format="json").status_code, 409)
        IndependentBoardPass.objects.update(expires_at=timezone.now() - timedelta(minutes=1))
        self.assertEqual(self.board.get(root + "memory/").status_code, 403)
        current = self.client.get(self.url).data
        self.assertEqual(self.client.delete(self.url, {"id": current["id"]}, format="json").status_code, 200)
        self.assertEqual(TeachingSession.objects.get().status, "ended")

    def test_managed_and_foreign_classes_denied(self):
        self.client.force_login(User.objects.create_user(username="other", email="other@example.test"))
        self.assertEqual(self.client.post(self.url).status_code, 403)
        self.client.force_login(self.teacher)
        self.room.organization = Institution.objects.create(name="School", created_by=self.teacher, code="TEST")
        self.room.save()
        self.assertEqual(self.client.post(self.url).status_code, 403)

    def test_csrf_required_logout_and_revocation(self):
        browser = APIClient(enforce_csrf_checks=True)
        browser.force_login(self.teacher)
        pin = self.client.post(self.url).data["pin"]
        self.assertEqual(browser.post(self.claim, {"pin": pin}).status_code, 403)
        csrf = browser.get("/api/auth/csrf/").data["csrfToken"]
        result = browser.post(self.claim, {"pin": pin}, HTTP_X_CSRFTOKEN=csrf)
        self.assertEqual(result.status_code, 200)
        self.assertNotIn("_auth_user_id", browser.session)
        self.assertEqual(browser.get(self.claim).data["id"], result.data["id"])
        TeachingEntitlement.objects.update(enabled=False)
        self.assertEqual(browser.get(self.claim).status_code, 403)
        self.assertEqual(browser.get(ROOT + result.data["id"] + "/teaching/materials/").status_code, 403)

    def test_expired_board_does_not_block_next_lesson(self):
        self.connect()
        IndependentBoardPass.objects.update(expires_at=timezone.now() - timedelta(minutes=1))
        response = self.client.post(f"/api/classes/{self.room.pk}/teaching-sessions/", {}, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(ClassMemory.objects.count(), 1)

    def test_suspend_restore_denies_old_board_cookie_without_ending_lesson(self):
        root = self.connect()
        staff = APIClient()
        staff.force_login(User.objects.create_user(username="staff", email="staff@example.test", is_staff=True))
        url = f"/api/admin/users/{self.teacher.pk}/"
        for active in (False, True):
            result = staff.patch(url, {"is_active": active}, format="json")
            self.assertEqual(result.status_code, 200, result.data)
            self.assertEqual(self.board.get(root + "memory/").status_code, 403)
        self.assertEqual(TeachingSession.objects.get().status, "active")
        # Account suspension also revoked the teacher account session.
        self.teacher.refresh_from_db()
        self.client.force_login(self.teacher)
        current = self.client.get(self.url).data
        self.assertEqual(self.client.delete(self.url, {"id": current["id"]}, format="json").status_code, 200)
        self.assertEqual(TeachingSession.objects.get().status, "ended")
        self.assertEqual(ClassMemory.objects.count(), 1)

    def test_password_change_revokes_old_pending_pin_and_active_board_cookie(self):
        pin = self.client.post(self.url, {}).data["pin"]
        self.teacher.set_password("New-Password-85!")
        self.teacher.save(update_fields=["password"])
        self.assertEqual(self.board.post(self.claim, {"pin": pin}).status_code, 403)
        self.client.force_login(self.teacher)
        root = self.connect()
        self.teacher.set_password("New-Password-86!")
        self.teacher.save(update_fields=["password"])
        self.assertEqual(self.board.get(root + "memory/").status_code, 403)
        self.assertEqual(TeachingSession.objects.get().status, "active")



class ConcurrentBoardClaimTests(TransactionTestCase):
    @skipUnlessDBFeature("has_select_for_update")
    def test_only_one_of_two_browsers_can_claim(self):
        teacher = User.objects.create_user(username="teacher")
        TeachingEntitlement.objects.create(user=teacher, enabled=True)
        room = Classroom.objects.create(name="Concurrent", created_by=teacher)
        ClassMembership.objects.create(classroom=room, user=teacher, role="teacher")
        client = APIClient()
        client.force_login(teacher)
        pin = client.post(f"/api/classes/{room.pk}/board-pin/").data["pin"]
        barrier = Barrier(2)

        def claim():
            try:
                browser = APIClient()
                barrier.wait(timeout=5)
                return browser.post(ROOT + "claim/", {"pin": pin}, format="json").status_code
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as pool:
            claims = [pool.submit(claim) for _ in range(2)]
            self.assertEqual(sorted(task.result(timeout=15) for task in claims), [200, 403])
        self.assertEqual(TeachingSession.objects.count(), 1)

    @skipUnlessDBFeature("has_select_for_update")
    def test_rotation_wins_while_personal_claim_waits_for_room_lock(self):
        from .portable_pin import teacher_for_pin
        teacher = User.objects.create_user(username="rotate-teacher", email="rotate@example.test")
        TeachingEntitlement.objects.create(user=teacher, enabled=True)
        room = Classroom.objects.create(name="Rotation", created_by=teacher)
        ClassMembership.objects.create(classroom=room, user=teacher, role="teacher")
        client = APIClient()
        client.force_login(teacher)
        pin_url = "/api/classroom-access/teacher-daily-pin/"
        pin = client.post(pin_url, {}, format="json").data["pin"]
        observed = Event()

        def observe(*args, **kwargs):
            result = teacher_for_pin(*args, **kwargs)
            if not kwargs.get("lock"):
                observed.set()
            return result

        def claim():
            try:
                return APIClient().post(ROOT + "claim/", {
                    "pin": pin, "class_id": str(room.pk),
                }, format="json").status_code
            finally:
                connections.close_all()

        with patch("classroom_access.portable_pin.teacher_for_pin", side_effect=observe):
            with ThreadPoolExecutor(max_workers=1) as pool:
                with transaction.atomic():
                    Classroom.objects.select_for_update().get(pk=room.pk)
                    attempt = pool.submit(claim)
                    self.assertTrue(observed.wait(timeout=5))
                    result = client.post(pin_url, {"rotate": True}, format="json")
                    self.assertEqual(result.status_code, 200, result.data)
                    self.assertNotEqual(result.data["pin"], pin)
                self.assertEqual(attempt.result(timeout=15), 403)
        self.assertFalse(TeachingSession.objects.exists())
