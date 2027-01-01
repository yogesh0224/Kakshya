import tempfile
from datetime import timedelta

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from teaching.models import ClassMemory
from .models import TeachingAccessRequest, TeachingEntitlement, User
from .test_email_verification import latest_token

ACCESS = "/api/auth/teaching-access/"
ASSETS = "/api/library/assets/"


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class IndependentTeachingTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.enterContext(override_settings(MEDIA_ROOT=directory.name))

    def register(self, name):
        client = APIClient()
        email = name.lower() + "@example.test"
        password = "Correct-Horse-71!"
        self.assertEqual(client.post("/api/auth/register/", {
            "name": name, "email": email, "password": password,
        }, format="json").status_code, 202)
        self.assertEqual(client.post("/api/auth/verification/confirm/", {
            "token": latest_token(),
        }, format="json").status_code, 200)
        self.assertEqual(client.post("/api/auth/login/", {
            "identifier": email, "password": password,
        }, format="json").status_code, 200)
        return client, User.objects.get(email=email)

    def activate(self):
        client, teacher = self.register("Tutor")
        self.assertTrue(client.get(ACCESS).data["can_start_free"])
        result = client.post(ACCESS, {"action": "start_free"}, format="json")
        self.assertEqual(result.status_code, 201, result.data)
        self.assertEqual(result.data["limits"]["memory_days"], 7)
        self.assertFalse(TeachingAccessRequest.objects.exists())
        return client, teacher

    def upload(self, client, extra=0):
        return client.post(ASSETS, {"file": SimpleUploadedFile(
            "lesson.pdf", b"%PDF-1.4 Lesson" + bytes(extra), content_type="application/pdf",
        )}, format="multipart")

    def save_lesson(self, client, student):
        created = client.post("/api/classes/", {"name": "Algebra", "subject": "Math"}, format="json")
        self.assertEqual(created.status_code, 201, created.data)
        root = f"/api/classes/{created.data['id']}/"
        joined = student.post(root + "join-requests/", {"method": "Invite link"}, format="json")
        self.assertEqual(joined.status_code, 201, joined.data)
        self.assertEqual(client.post(root + f"join-requests/{joined.data['id']}/approve/").status_code, 200)
        asset = self.upload(client)
        self.assertEqual(asset.status_code, 201, asset.data)
        shared = client.post(root + "resources/", {
            "name": "Equations.pdf", "kind": "pdf", "visibility": "class-visible", "asset_id": asset.data["id"],
        }, format="json")
        self.assertEqual(shared.status_code, 201, shared.data)
        started = client.post(root + "teaching-sessions/", {"mode": "classroom"}, format="json")
        self.assertEqual(started.status_code, 201, started.data)
        session = f"/api/teaching-sessions/{started.data['id']}/"
        moment = client.post(session + "moments/", {
            "kind": "resource", "resource_id": shared.data["id"], "resource_position": 1,
        }, format="json")
        self.assertEqual(moment.status_code, 201, moment.data)
        saved = client.post(session + "end/", {"title": "Equations"}, format="json")
        self.assertEqual(saved.status_code, 201, saved.data)
        return root, session, ClassMemory.objects.get(pk=saved.data["id"])

    def decide(self, teacher, status="approved"):
        admin = APIClient()
        admin.force_login(User.objects.create_user(username="reviewer", is_staff=True))
        record = TeachingAccessRequest.objects.get(user=teacher)
        return admin.patch(f"/api/admin/teaching-requests/{record.pk}/", {"status": status}, format="json")

    def test_new_teacher_student_expiry_and_approval(self):
        client, teacher = self.activate()
        student, learner = self.register("Learner")
        self.assertFalse(TeachingEntitlement.objects.filter(user=learner).exists())
        self.assertEqual(student.post("/api/classes/", {"name": "Forbidden"}).status_code, 403)
        root, session, memory = self.save_lesson(client, student)
        self.assertAlmostEqual((memory.expires_at - memory.created_at).total_seconds(), 604800, delta=5)
        detail = f"/api/memories/{memory.pk}/"
        original = memory.snapshot
        for viewer, view in [(student, "student-index"), (client, "summary")]:
            self.assertTrue(viewer.get(detail).data["snapshot"]["trace"])
            self.assertTrue(viewer.get(root + "memories/?view=" + view).data["results"][0]["expires_at"])
        ClassMemory.objects.filter(pk=memory.pk).update(
            created_at=timezone.now() - timedelta(days=8), expires_at=timezone.now() - timedelta(days=1),
        )
        for viewer, view in [(student, "student-index"), (client, "summary")]:
            self.assertEqual(viewer.get(root + "memories/?view=" + view).data["results"], [])
            self.assertEqual(viewer.get(root + "memories/").data, [])
            for url in (detail, session + "state/", session + "moments/", session + "annotations/"):
                self.assertEqual(viewer.get(url).status_code, 404, url)
        self.assertEqual(client.post(session + "end/").status_code, 404)
        for _ in range(2):
            self.assertEqual(client.post(ACCESS, {"action": "extend"}).data["extension_status"], "pending")
        self.assertEqual(TeachingAccessRequest.objects.count(), 1)
        self.assertEqual(self.decide(teacher).status_code, 200)
        memory.refresh_from_db()
        self.assertEqual(memory.snapshot, original)
        self.assertEqual(memory.expires_at - memory.created_at, timedelta(days=90))
        self.assertEqual(student.get(detail).status_code, 200)
        self.assertEqual(client.get(ACCESS).data["limits"]["files"], 100)

    def test_grandfathered_teacher_and_old_lesson(self):
        client, teacher = self.register("Existing")
        TeachingEntitlement.objects.create(user=teacher, enabled=True)
        self.assertEqual(client.post(ACCESS, {"action": "start_free"}).status_code, 403)
        student, _ = self.register("Learner")
        root, _, memory = self.save_lesson(client, student)
        self.assertIsNone(memory.expires_at)
        ClassMemory.objects.filter(pk=memory.pk).update(created_at=timezone.now() - timedelta(days=500))
        for viewer in (client, student):
            self.assertEqual(viewer.get(root + "memories/").data[0]["title"], "Equations")
        for _ in range(6):
            self.assertEqual(self.upload(client).status_code, 201)
        self.assertNotIn("limits", client.get(ACCESS).data)

    def test_library_limits_and_decline_keep_teaching_available(self):
        client, teacher = self.activate()
        self.assertEqual(self.upload(client, 10 * 1024 ** 2).status_code, 413)
        for _ in range(5):
            self.assertEqual(self.upload(client).status_code, 201)
        self.assertEqual(self.upload(client).status_code, 409)
        self.assertEqual(client.get("/api/library/storage-usage/").data["asset_count"], 5)
        client.post(ACCESS, {"action": "extend"})
        self.assertEqual(self.decide(teacher, "declined").status_code, 200)
        self.assertTrue(client.get(ACCESS).data["teaching_enabled"])
        self.assertEqual(client.get(ACCESS).data["limits"]["plan"], "free")

    def test_disabled_or_managed_cannot_self_grant(self):
        client, teacher = self.register("Managed")
        for attribute in ("self_service_account", "email"):
            original = getattr(teacher, attribute)
            setattr(teacher, attribute, False if attribute == "self_service_account" else "other@example.test")
            teacher.save()
            self.assertEqual(client.post(ACCESS, {"action": "start_free"}).status_code, 403)
            setattr(teacher, attribute, original)
            teacher.save()
        TeachingEntitlement.objects.create(user=teacher, enabled=False)
        self.assertEqual(client.post(ACCESS, {"action": "start_free"}).status_code, 403)

    def test_approval_cannot_undo_suspension(self):
        client, teacher = self.activate()
        client.post(ACCESS, {"action": "extend"})
        TeachingEntitlement.objects.filter(user=teacher).update(enabled=False)
        self.assertEqual(self.decide(teacher).status_code, 409)
        self.assertEqual(client.get(ACCESS).data["status"], "suspended")

    def test_extension_leaves_permanent_and_out_of_grace_memories_untouched(self):
        client, teacher = self.activate()
        student, _ = self.register("Learner")
        _, _, memory = self.save_lesson(client, student)
        _, _, permanent = self.save_lesson(client, student)
        expired = timezone.now() - timedelta(days=8)
        ClassMemory.objects.filter(pk=memory.pk).update(
            created_at=expired - timedelta(days=7), expires_at=expired,
        )
        ClassMemory.objects.filter(pk=permanent.pk).update(expires_at=None)
        client.post(ACCESS, {"action": "extend"})
        self.assertEqual(self.decide(teacher).status_code, 200)
        memory.refresh_from_db()
        permanent.refresh_from_db()
        self.assertEqual(memory.expires_at, expired)
        self.assertIsNone(permanent.expires_at)
        self.assertEqual(student.get(f"/api/memories/{memory.pk}/").status_code, 404)
        self.assertEqual(student.get(f"/api/memories/{permanent.pk}/").status_code, 200)

    @override_settings(KAKSHYA_INSTITUTION_REVIEW_ONLY=False)
    def test_personal_plan_does_not_grant_institution_creation_or_expire_managed_lessons(self):
        from operations.models import Institution
        from classrooms.models import Classroom
        from teaching.models import TeachingSession
        from teaching.services import end_teaching_session

        client, teacher = self.activate()
        self.assertEqual(client.post("/api/institutions/", {"name": "Test School"}).status_code, 403)
        org = Institution.objects.create(name="School", code="SCHOOL")
        classroom = Classroom.objects.create(name="Managed", organization=org, created_by=teacher)
        session = TeachingSession.objects.create(classroom=classroom, started_by=teacher, mode="classroom")
        memory = end_teaching_session(session=session, user=teacher, title="Managed lesson")
        self.assertIsNone(memory.expires_at)
