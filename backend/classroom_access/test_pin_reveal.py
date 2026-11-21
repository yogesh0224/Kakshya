"""Authenticated teacher PIN recovery without changing today's issued code.

Run only with Django's verified disposable isolated test database.
"""
from unittest.mock import patch

from django.test import TestCase, override_settings
from rest_framework.test import APIClient
from authenticate.models import User
from operations.models import Institution, InstitutionMembership

from .models import (
    ClassShift, ClassroomAccessAudit, RoomDeviceSession,
    ShiftTeachingState, TeacherDailyPin,
)
from .test_room_pairing import RoomBoardPairingTests
from .services import check_teacher_daily_pin


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class TeacherDailyPinRevealTests(TestCase):
    def setUp(self):
        RoomBoardPairingTests.setUp(self)
        self.status_url = f"/api/institutions/{self.org.pk}/my-classroom-pin/"
        self.reveal_url = self.status_url + "reveal/"

    def call(self, method, client=None, data=None, path=None):
        client = client or self.phone
        with patch("classroom_access.teaching_services.nepal_day",
                   return_value=self.shift.local_date):
            return getattr(client, method)(path or self.status_url,
                                            data or {}, format="json")

    def test_pin_reveal_rechecks_school_role_after_institution_lock(self):
        issued = self.call("post")
        self.assertEqual(issued.status_code, 201, issued.data)
        original = Institution.objects.select_for_update

        def revoke_during_lock(*args, **kwargs):
            InstitutionMembership.objects.filter(
                institution=self.org, user=self.teacher,
            ).update(active=False)
            return original(*args, **kwargs)

        with patch.object(Institution.objects, "select_for_update",
                          side_effect=revoke_during_lock):
            denied = self.call("post", path=self.reveal_url)
        self.assertEqual(denied.status_code, 403, denied.data)
        self.assertNotIn(issued.data["pin"], str(denied.data))
        self.assertFalse(ClassroomAccessAudit.objects.filter(
            actor=self.teacher, action="teacher_daily_pin_self_viewed",
        ).exists())

    def test_pin_reveal_rechecks_disabled_account_after_institution_lock(self):
        issued = self.call("post")
        self.assertEqual(issued.status_code, 201, issued.data)
        original = Institution.objects.select_for_update

        def disable_during_lock(*args, **kwargs):
            User.objects.filter(pk=self.teacher.pk).update(is_active=False)
            return original(*args, **kwargs)

        with patch.object(Institution.objects, "select_for_update",
                          side_effect=disable_during_lock):
            denied = self.call("post", path=self.reveal_url)
        self.assertEqual(denied.status_code, 403, denied.data)
        self.assertNotIn(issued.data["pin"], str(denied.data))
        self.assertFalse(ClassroomAccessAudit.objects.filter(
            actor=self.teacher, action="teacher_daily_pin_self_viewed",
        ).exists())

    def test_teacher_views_same_pin_without_rolling_generation_or_invalidating_it(self):
        issued = self.call("post")
        self.assertEqual(issued.status_code, 201, issued.data)
        pin = issued.data["pin"]
        record = TeacherDailyPin.objects.get(
            institution=self.org, teacher=self.teacher,
            local_date=self.shift.local_date,
        )
        verifier = record.pin_verifier
        generation = record.generation
        status = self.call("get")
        self.assertEqual(status.status_code, 200, status.data)
        self.assertTrue(status.data["issued"])
        self.assertNotIn(pin, str(status.data))
        response = self.call("post", path=self.reveal_url)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["pin"], pin)
        self.assertEqual(response["Cache-Control"], "private, no-store")
        record.refresh_from_db()
        self.assertEqual(record.generation, generation)
        self.assertEqual(record.pin_verifier, verifier)
        self.assertTrue(ClassroomAccessAudit.objects.filter(
            institution=self.org, actor=self.teacher,
            action="teacher_daily_pin_self_viewed", target_id=str(record.pk),
        ).exists())
        self.assertNotIn(pin, str(ClassroomAccessAudit.objects.filter(
            action="teacher_daily_pin_self_viewed",
        ).values_list("action", "target_id")))

    def test_teacher_can_replace_code_and_view_only_replacement(self):
        before = self.call("post")
        original = before.data["pin"]
        replaced = self.call("post", data={"rotate": True})
        self.assertEqual(replaced.status_code, 201, replaced.data)
        self.assertNotEqual(replaced.data["pin"], original)
        current = self.call("post", path=self.reveal_url)
        self.assertEqual(current.status_code, 200, current.data)
        self.assertEqual(current.data["pin"], replaced.data["pin"])
        self.assertNotEqual(current.data["pin"], original)

    def test_school_removal_invalidates_pin_even_after_reassignment(self):
        original = self.call("post")
        self.assertEqual(original.status_code, 201, original.data)
        original_pin = original.data["pin"]
        from operations.models import InstitutionMembership
        member = InstitutionMembership.objects.get(
            institution=self.org, user=self.teacher,
        )
        removed = self.manager.delete(
            f"/api/institutions/{self.org.pk}/members/{member.pk}/",
        )
        self.assertEqual(removed.status_code, 204, removed.data)
        record = TeacherDailyPin.objects.get(
            institution=self.org, teacher=self.teacher,
            local_date=self.shift.local_date,
        )
        self.assertIsNotNone(record.revoked_at)
        self.assertGreater(record.generation, 1)
        self.assertEqual(self.call("post", path=self.reveal_url).status_code, 403)

        member.active = True
        member.save(update_fields=["active"])
        assigned = self.manager.post(
            f"/api/institutions/{self.org.pk}/classes/{self.management.pk}/assignments/",
            {"membership_id": str(member.pk)}, format="json",
        )
        self.assertEqual(assigned.status_code, 200, assigned.data)
        # The previous PIN must NOT be recoverable after explicit reattachment.
        self.assertEqual(self.call("post", path=self.reveal_url).status_code, 400)
        # Board verification must deny the stolen code *after* this teacher
        # regains exactly the same institution and class assignment.
        self.assertFalse(check_teacher_daily_pin(
            institution=self.org, teacher=self.teacher,
            on_date=self.shift.local_date, pin=original_pin,
        ))
        replacement = self.call("post")
        self.assertEqual(replacement.status_code, 201, replacement.data)
        self.assertNotEqual(replacement.data["pin"], original_pin)
        self.assertFalse(check_teacher_daily_pin(
            institution=self.org, teacher=self.teacher,
            on_date=self.shift.local_date, pin=original_pin,
        ))
        self.assertTrue(check_teacher_daily_pin(
            institution=self.org, teacher=self.teacher,
            on_date=self.shift.local_date, pin=replacement.data["pin"],
        ))

    def test_last_class_unassignment_revokes_pin_but_other_class_preserves_it(self):
        issued = self.call("post")
        self.assertEqual(issued.status_code, 201, issued.data)
        from operations.models import InstitutionMembership
        from classrooms.models import ClassMembership
        member = InstitutionMembership.objects.get(institution=self.org, user=self.teacher)
        # With another active class, unassigning the first class must not
        # invalidate teaching access in the second class.
        ClassMembership.objects.create(
            classroom=self.science, user=self.teacher,
            role=ClassMembership.Role.TEACHER,
        )
        first = self.manager.delete(
            f"/api/institutions/{self.org.pk}/classes/{self.management.pk}/"
            f"assignments/{member.pk}/",
        )
        self.assertEqual(first.status_code, 204, first.data)
        self.assertEqual(
            self.call("post", path=self.reveal_url).data["pin"],
            issued.data["pin"],
        )
        self.assertTrue(check_teacher_daily_pin(
            institution=self.org, teacher=self.teacher,
            on_date=self.shift.local_date, pin=issued.data["pin"],
        ))

        last = self.manager.delete(
            f"/api/institutions/{self.org.pk}/classes/{self.science.pk}/"
            f"assignments/{member.pk}/",
        )
        self.assertEqual(last.status_code, 204, last.data)
        record = TeacherDailyPin.objects.get(
            institution=self.org, teacher=self.teacher,
            local_date=self.shift.local_date,
        )
        self.assertIsNotNone(record.revoked_at)
        self.assertEqual(self.call("post", path=self.reveal_url).status_code, 403)
        self.assertFalse(check_teacher_daily_pin(
            institution=self.org, teacher=self.teacher,
            on_date=self.shift.local_date, pin=issued.data["pin"],
        ))

    def test_missing_pin_cannot_be_shown_or_silently_generated(self):
        missing = self.call("post", path=self.reveal_url)
        self.assertEqual(missing.status_code, 400, missing.data)
        self.assertFalse(TeacherDailyPin.objects.exists())

    def test_other_teacher_and_signed_out_user_cannot_view_pin(self):
        issued = self.call("post")
        pin = issued.data["pin"]
        outsider = APIClient()
        outsider.force_login(self.outsider)
        self.assertEqual(self.call("post", client=outsider, path=self.reveal_url).status_code, 403)
        anonymous = APIClient()
        self.assertIn(self.call("post", client=anonymous, path=self.reveal_url).status_code, (401, 403))
        admin = self.call("post", client=self.manager, path=self.reveal_url)
        self.assertEqual(admin.status_code, 403)
        self.assertNotIn(pin, str(admin.data))

    def test_rotation_during_active_classroom_turn_is_blocked(self):
        issued = self.call("post")
        self.assertEqual(issued.status_code, 201, issued.data)
        room = RoomBoardPairingTests.create_room(self)
        RoomBoardPairingTests.pair(self, room["pairing_code"])
        session = RoomDeviceSession.objects.get(
            room_id=room["room"]["id"], revoked_at__isnull=True,
        )
        self.shift.status = ClassShift.Status.ACTIVE
        self.shift.save(update_fields=["status"])
        ShiftTeachingState.objects.create(
            shift=self.shift, room_session=session,
            current_teacher=self.teacher, started_at=self.now,
        )
        denied = self.call("post", data={"rotate": True})
        self.assertEqual(denied.status_code, 409, denied.data)
        self.assertEqual(self.call("post", path=self.reveal_url).data["pin"],
                         issued.data["pin"])
        record = TeacherDailyPin.objects.get(
            institution=self.org, teacher=self.teacher,
            local_date=self.shift.local_date,
        )
        self.assertEqual(record.generation, 1)

    def test_reveal_limited_even_for_authenticated_teacher(self):
        self.call("post")
        for _ in range(4):
            response = self.call("post", path=self.reveal_url)
            self.assertEqual(response.status_code, 200, response.data)
        rejected = self.call("post", path=self.reveal_url)
        self.assertEqual(rejected.status_code, 429, rejected.data)

    def test_revoked_pin_cannot_be_revealed(self):
        self.call("post")
        TeacherDailyPin.objects.filter(
            institution=self.org, teacher=self.teacher,
            local_date=self.shift.local_date,
        ).update(revoked_at=self.now)
        forbidden = self.call("post", path=self.reveal_url)
        self.assertEqual(forbidden.status_code, 400, forbidden.data)
