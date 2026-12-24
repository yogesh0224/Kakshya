from datetime import timedelta
from django.core.cache import cache
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase, APIClient
from authenticate.models import User, TeachingEntitlement
from classrooms.models import Classroom, ClassMembership, Resource
from operations.models import Institution, InstitutionMembership
from teaching.models import TeachingSession, ClassMemory
from .models import TeacherDailyPin, PortableTeacherPin
from .services import check_teacher_daily_pin
from .teaching_services import nepal_day
from .independent import ROOT


@override_settings(KAKSHYA_CLASSROOM_ACCESS_ENABLED=True, KAKSHYA_CLASSROOM_LOBBY_ENABLED=True)
class PortablePinTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.teacher = User.objects.create_user(username="ram", email="ram@example.test")
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        self.client.force_login(self.teacher)
        self.personal = Classroom.objects.create(name="Tuition", created_by=self.teacher)
        self.other = Classroom.objects.create(name="Unassigned", created_by=self.teacher)
        ClassMembership.objects.create(classroom=self.personal, user=self.teacher, role="teacher")
        self.orgs = []
        for i in range(4):
            org = Institution.objects.create(name=f"College {i}", code=f"COL{i}", created_by=self.teacher)
            InstitutionMembership.objects.create(institution=org, user=self.teacher, role="teacher")
            room = Classroom.objects.create(name=f"Class {i}", organization=org, created_by=self.teacher)
            ClassMembership.objects.create(classroom=room, user=self.teacher, role="teacher")
            self.orgs.append(org)
        self.url = "/api/classroom-access/teacher-daily-pin/"

    def test_same_pin_across_four_colleges_and_personal_class(self):
        issued = self.client.post(self.url, {}, format="json")
        self.assertEqual(issued.status_code, 200, issued.data)
        pin = issued.data["pin"]
        self.assertRegex(pin, r"^[0-9]{12}$")
        self.assertEqual(self.client.post(self.url, {}).data["pin"], pin)
        self.assertEqual(PortableTeacherPin.objects.count(), 1)
        for org in self.orgs:
            self.assertTrue(check_teacher_daily_pin(institution=org, teacher=self.teacher, on_date=nepal_day(), pin=pin))
        self.assertEqual(APIClient().post(ROOT + "claim/", {"pin": pin, "class_code": self.other.class_code}).status_code, 403)
        board = APIClient()
        opened = board.post(ROOT + "claim/", {"pin": pin, "class_code": self.personal.class_code})
        self.assertEqual(opened.status_code, 200, opened.data)
        self.assertEqual(opened.data["class_id"], str(self.personal.pk))
        self.assertEqual(APIClient().post(ROOT + "claim/", {"pin": pin, "class_code": self.personal.class_code}).status_code, 409)
        for room in [self.personal, self.other]:
            Resource.objects.create(classroom=room, uploaded_by=self.teacher, name=room.name, kind="link",
                                    source_url="https://example.org", visibility="class-visible")
        root = ROOT + opened.data["id"] + "/teaching/"
        self.assertEqual([x["name"] for x in board.get(root + "materials/").data["materials"]], ["Tuition"])
        lesson = board.get(root + "memory/").data
        result = board.post(root + "memory/finish/", {
            "expected_revision": lesson["revision"], "expected_session_id": lesson["session_id"],
            "snapshot": {"boards": lesson["boards"], "stage": lesson["stage"], "pages": [],
                         "visits": [], "finish_attempt_id": "e" * 32},
        }, format="json")
        self.assertEqual(result.status_code, 200, result.data)
        self.assertTrue(result.data["ended"])
        again = board.post(ROOT + "claim/", {"pin": pin, "class_code": self.personal.class_code})
        self.assertEqual(again.status_code, 200, again.data)
        self.assertEqual(ClassMemory.objects.count(), 1)
        self.assertEqual(TeachingSession.objects.filter(classroom=self.personal).count(), 2)

    def test_rotation_and_revoked_scope(self):
        pin = self.client.post(self.url, {}).data["pin"]
        TeacherDailyPin.objects.filter(teacher=self.teacher, institution=self.orgs[0]).update(revoked_at=timezone.now())
        new = self.client.post(self.url, {"rotate": True}, format="json").data["pin"]
        self.assertNotEqual(pin, new)
        self.assertFalse(check_teacher_daily_pin(institution=self.orgs[0], teacher=self.teacher, on_date=nepal_day(), pin=new))
        self.assertFalse(check_teacher_daily_pin(institution=self.orgs[1], teacher=self.teacher, on_date=nepal_day(), pin=pin))
        self.assertTrue(check_teacher_daily_pin(institution=self.orgs[1], teacher=self.teacher, on_date=nepal_day(), pin=new))
        self.assertFalse(check_teacher_daily_pin(institution=self.orgs[1], teacher=self.teacher, on_date=nepal_day()+timedelta(days=1), pin=new))
        self.assertEqual(APIClient().post(self.url, {}).status_code, 403)

    def test_password_change_invalidates_daily_pin_in_every_scope(self):
        pin = self.client.post(self.url, {}).data["pin"]
        self.teacher.set_password("New-Password-97!")
        self.teacher.save(update_fields=["password"])
        self.assertFalse(check_teacher_daily_pin(institution=self.orgs[0], teacher=self.teacher,
                                                on_date=nepal_day(), pin=pin))
        self.assertEqual(APIClient().post(ROOT + "claim/", {"pin": pin, "choose_class": True}, format="json").status_code, 403)
        self.client.force_login(self.teacher)
        new = self.client.post(self.url, {}).data["pin"]
        self.assertNotEqual(pin, new)
        self.assertTrue(check_teacher_daily_pin(institution=self.orgs[0], teacher=self.teacher,
                                               on_date=nepal_day(), pin=new))

    def test_suspend_restore_never_reactivates_daily_pin(self):
        pin = self.client.post(self.url, {}).data["pin"]
        staff = APIClient()
        staff.force_login(User.objects.create_user(username="staff", is_staff=True))
        url = f"/api/admin/users/{self.teacher.pk}/"
        for enabled in (False, True):
            result = staff.patch(url, {"teaching_enabled": enabled}, format="json")
            self.assertEqual(result.status_code, 200, result.data)
            self.assertEqual(APIClient().post(ROOT + "claim/", {"pin": pin, "choose_class": True}, format="json").status_code, 403)
        new = self.client.post(self.url, {}).data["pin"]
        self.assertNotEqual(pin, new)
        self.assertEqual(APIClient().post(ROOT + "claim/", {"pin": new, "choose_class": True}, format="json").status_code, 200)
        self.assertFalse(check_teacher_daily_pin(institution=self.orgs[0], teacher=self.teacher,
                                                on_date=nepal_day(), pin=new))

    def test_non_object_pin_request_is_rejected_without_changes(self):
        self.assertEqual(self.client.post(self.url, [], format="json").status_code, 400)
        self.assertFalse(PortableTeacherPin.objects.exists())
        pin = self.client.post(self.url, {}).data["pin"]
        self.assertEqual(self.client.post(self.url, ["rotate"], format="json").status_code, 400)
        self.assertEqual(self.client.post(self.url, {}).data["pin"], pin)
