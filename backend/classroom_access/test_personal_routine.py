from django.core.cache import cache
from django.test import override_settings
from rest_framework.test import APIClient, APITestCase
from authenticate.models import User, TeachingEntitlement
from classrooms.models import Classroom, ClassMembership
from operations.models import Institution, InstitutionMembership
from teaching.models import TeachingSession
from .models import PersonalTeachingSlot
from .independent import ROOT


@override_settings(KAKSHYA_CLASSROOM_ACCESS_ENABLED=True, KAKSHYA_CLASSROOM_LOBBY_ENABLED=True)
class PersonalRoutineTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.teacher = User.objects.create_user(username="ram", email="ram@example.test")
        self.other = User.objects.create_user(username="other", email="other@example.test")
        for user in (self.teacher, self.other):
            TeachingEntitlement.objects.create(user=user, enabled=True)
        self.personal = Classroom.objects.create(name="Tuition", created_by=self.teacher)
        self.unassigned = Classroom.objects.create(name="Other", created_by=self.other)
        org = Institution.objects.create(name="College", code="COL", created_by=self.teacher)
        InstitutionMembership.objects.create(institution=org, user=self.teacher, role="teacher")
        self.managed = Classroom.objects.create(name="Managed", organization=org, created_by=self.teacher)
        for room in (self.personal, self.managed):
            ClassMembership.objects.create(classroom=room, user=self.teacher, role="teacher")
        ClassMembership.objects.create(classroom=self.unassigned, user=self.other, role="teacher")
        self.client.force_login(self.teacher)
        self.routine = "/api/classroom-access/personal-routine/"
        self.start = f"/api/classes/{self.personal.pk}/teaching-sessions/"
        self.payload = {"classroom": str(self.personal.pk), "weekday": 2, "date": None,
                        "starts_at": "09:00", "ends_at": "09:45", "location": "Other college"}

    def test_routine_crud_and_scope(self):
        saved = self.client.post(self.routine, self.payload, format="json")
        self.assertEqual(saved.status_code, 201, saved.data)
        detail = self.routine + saved.data["id"] + "/"
        for room in [self.managed, self.unassigned]:
            self.assertEqual(self.client.post(self.routine, {**self.payload, "classroom": str(room.pk)}, format="json").status_code, 400)
        for change in [{"date": "2027-01-01"}, {"ends_at":"08:00"}, {"weekday":7}]:
            self.assertEqual(self.client.post(self.routine, {**self.payload, **change}, format="json").status_code, 400)
        self.assertEqual(self.client.put(detail, {**self.payload, "weekday": None, "date":"2027-01-01"}, format="json").status_code, 200)
        self.assertEqual(len(self.client.get(self.routine).data["slots"]), 1)
        other = APIClient(); other.force_login(self.other)
        self.assertEqual(other.get(self.routine).data["slots"], [])
        self.assertEqual(other.delete(detail).status_code, 404)
        self.assertEqual(self.client.delete(detail).status_code, 200)
        self.assertFalse(PersonalTeachingSlot.objects.exists())

    def test_pin_picker_and_own_device_are_separate(self):
        first = self.client.post(self.start, {"mode":"classroom"})
        self.assertEqual(first.status_code, 201, first.data)
        resumed = self.client.post(self.start, {"mode":"classroom"})
        self.assertEqual(resumed.status_code, 200, resumed.data)
        self.assertEqual(resumed.data["id"], first.data["id"])
        pin = self.client.post("/api/classroom-access/teacher-daily-pin/", {}).data["pin"]
        board = APIClient()
        self.assertEqual(board.post(ROOT+"claim/", {"pin":"000000000000", "choose_class":True}).status_code, 403)
        choices = board.post(ROOT+"claim/", {"pin":pin, "choose_class":True}, format="json")
        self.assertEqual(choices.status_code, 200, choices.data)
        self.assertEqual([str(c["id"]) for c in choices.data["classes"]], [str(self.personal.pk)])
        self.assertEqual(board.post(ROOT+"claim/", {"pin":pin,"class_id":str(self.personal.pk)}).status_code, 409)
        self.assertEqual(board.post(ROOT+"claim/", {"pin":pin,"class_id":str(self.managed.pk)}).status_code, 403)
        self.assertEqual(board.post(ROOT+"claim/", {"pin":pin,"class_id":str(self.unassigned.pk)}).status_code, 403)
        from teaching.services import end_teaching_session
        end_teaching_session(session=TeachingSession.objects.get(pk=first.data["id"]), user=self.teacher, title="Tuition")
        opened = board.post(ROOT+"claim/", {"pin":pin,"class_id":str(self.personal.pk)})
        self.assertEqual(opened.status_code, 200, opened.data)
        self.assertEqual(self.client.post(self.start, {"mode":"classroom"}).status_code, 409)
        self.assertEqual(self.client.post(f"/api/classes/{self.managed.pk}/teaching-sessions/", {"mode":"classroom"}).status_code, 403)
