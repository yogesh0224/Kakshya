"""Phase 1 contract tests: no class account or PIN may grant teaching access."""
from datetime import date, datetime, timedelta, timezone as utc_timezone
from unittest.mock import patch

from django.contrib.auth.hashers import check_password
from django.core.exceptions import PermissionDenied, ValidationError
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from authenticate.models import TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership
from operations.models import Institution, InstitutionMembership

from .models import ClassAccount, ClassShift, ClassroomAccessAudit, TeacherDailyPin, TeachingPeriod
from .services import (
    borrow_next_period_minutes, check_teacher_daily_pin, create_period,
    create_shift, issue_class_account, issue_teacher_daily_pin,
    revoke_teacher_daily_pin,
)


def when(hour, minute=0):
    # November is UTC+5:45 in the Nepal example; store UTC-aware instants.
    return datetime(2026, 11, 8, hour, minute, tzinfo=utc_timezone.utc)


class ClassroomAccessFoundationTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            username="access-coordinator", email="coordinator@example.test",
            password="Coordinator-Password-71!", display_name="Academic Coordinator",
        )
        self.teacher = User.objects.create_user(
            username="access-teacher", email="teacher@example.test",
            password="Teacher-Password-71!", display_name="Computer Science Teacher",
        )
        self.other = User.objects.create_user(
            username="access-outsider", password="Outsider-Password-71!",
        )
        TeachingEntitlement.objects.create(user=self.teacher, enabled=True)
        self.org = Institution.objects.create(
            name="Example School", code="EXAMPLE-CLASS-ACCESS",
            created_by=self.owner,
        )
        InstitutionMembership.objects.create(
            institution=self.org, user=self.owner, role="coordinator",
        )
        InstitutionMembership.objects.create(
            institution=self.org, user=self.teacher, role="teacher",
        )
        self.class_a = Classroom.objects.create(
            organization=self.org, name="Management 11A", created_by=self.owner,
        )
        self.class_b = Classroom.objects.create(
            organization=self.org, name="Science 11B", created_by=self.owner,
        )
        for classroom in (self.class_a, self.class_b):
            ClassMembership.objects.create(
                classroom=classroom, user=self.teacher, role="teacher",
                status="active",
            )
        self.day = date(2026, 11, 8)

    def test_class_account_is_not_django_user_and_rotates_secret(self):
        first = issue_class_account(coordinator=self.owner, classroom=self.class_a)
        record = ClassAccount.objects.get(classroom=self.class_a)
        self.assertEqual(first["login_name"], f"class-{self.class_a.pk.hex}")
        self.assertTrue(check_password(first["password"], record.password_hash))
        self.assertNotEqual(first["password"], record.password_hash)
        self.assertEqual(User.objects.count(), 3)

        second = issue_class_account(coordinator=self.owner, classroom=self.class_a)
        record.refresh_from_db()
        self.assertEqual(second["login_name"], first["login_name"])
        self.assertNotEqual(first["password"], second["password"])
        self.assertFalse(check_password(first["password"], record.password_hash))
        self.assertEqual(record.generation, 2)
        self.assertEqual(ClassroomAccessAudit.objects.count(), 2)
        self.assertFalse(ClassroomAccessAudit.objects.filter(
            target_id__contains=second["password"],
        ).exists())

    def test_outsider_cannot_issue_a_class_account_or_daily_pin(self):
        with self.assertRaises(PermissionDenied):
            issue_class_account(coordinator=self.other, classroom=self.class_a)
        with self.assertRaises(PermissionDenied):
            issue_teacher_daily_pin(
                coordinator=self.other, institution=self.org,
                teacher=self.teacher, on_date=self.day,
            )
        self.assertFalse(ClassAccount.objects.exists())
        self.assertFalse(TeacherDailyPin.objects.exists())

    def test_pin_is_four_digits_and_reusable_for_different_assigned_classes(self):
        with patch("classroom_access.services.secrets.randbelow", return_value=7):
            result = issue_teacher_daily_pin(
                coordinator=self.owner, institution=self.org,
                teacher=self.teacher, on_date=self.day,
            )
        self.assertEqual(result["pin"], "0007")
        record = TeacherDailyPin.objects.get(teacher=self.teacher)
        self.assertEqual(record.pin_verifier.__len__(), 64)
        self.assertNotIn("0007", record.pin_verifier)
        self.assertTrue(check_teacher_daily_pin(
            institution=self.org, teacher=self.teacher, on_date=self.day, pin="0007",
        ))
        self.assertFalse(check_teacher_daily_pin(
            institution=self.org, teacher=self.teacher, on_date=self.day, pin="7",
        ))
        self.assertFalse(check_teacher_daily_pin(
            institution=self.org, teacher=self.teacher, on_date=self.day, pin="0008",
        ))
        self.assertFalse(check_teacher_daily_pin(
            institution=self.org, teacher=self.other, on_date=self.day, pin="0007",
        ))
        self.assertFalse(check_teacher_daily_pin(
            institution=self.org, teacher=self.teacher,
            on_date=date(2026, 11, 9), pin="0007",
        ))
        # One daily PIN belongs to the teacher, not either class.
        self.assertEqual(TeacherDailyPin.objects.filter(teacher=self.teacher).count(), 1)
        self.assertEqual(self.class_a.memberships.filter(user=self.teacher).count(), 1)
        self.assertEqual(self.class_b.memberships.filter(user=self.teacher).count(), 1)

    def test_revoked_institution_membership_or_teaching_assignment_invalidates_pin(self):
        result = issue_teacher_daily_pin(
            coordinator=self.owner, institution=self.org,
            teacher=self.teacher, on_date=self.day,
        )
        self.assertTrue(check_teacher_daily_pin(
            institution=self.org, teacher=self.teacher,
            on_date=self.day, pin=result["pin"],
        ))
        membership = InstitutionMembership.objects.get(
            institution=self.org, user=self.teacher,
        )
        membership.active = False
        membership.save(update_fields=["active"])
        self.assertFalse(check_teacher_daily_pin(
            institution=self.org, teacher=self.teacher,
            on_date=self.day, pin=result["pin"],
        ))
        membership.active = True
        membership.save(update_fields=["active"])
        ClassMembership.objects.filter(
            classroom__organization=self.org, user=self.teacher,
        ).update(status=ClassMembership.Status.PAUSED)
        self.assertFalse(check_teacher_daily_pin(
            institution=self.org, teacher=self.teacher,
            on_date=self.day, pin=result["pin"],
        ))

    def test_rotating_or_revoking_pin_invalidates_old_value(self):
        with patch("classroom_access.services.secrets.randbelow", side_effect=[1234, 5678]):
            first = issue_teacher_daily_pin(
                coordinator=self.owner, institution=self.org,
                teacher=self.teacher, on_date=self.day,
            )
            second = issue_teacher_daily_pin(
                coordinator=self.owner, institution=self.org,
                teacher=self.teacher, on_date=self.day,
            )
        self.assertNotEqual(first["pin"], second["pin"])
        self.assertFalse(check_teacher_daily_pin(
            institution=self.org, teacher=self.teacher,
            on_date=self.day, pin=first["pin"],
        ))
        self.assertTrue(check_teacher_daily_pin(
            institution=self.org, teacher=self.teacher,
            on_date=self.day, pin=second["pin"],
        ))
        self.assertTrue(revoke_teacher_daily_pin(
            coordinator=self.owner, institution=self.org,
            teacher=self.teacher, on_date=self.day,
        ))
        self.assertFalse(check_teacher_daily_pin(
            institution=self.org, teacher=self.teacher,
            on_date=self.day, pin=second["pin"],
        ))

    def test_one_institution_day_cannot_issue_duplicate_pins(self):
        second_teacher = User.objects.create_user(
            username="second-access-teacher",
            email="second-access-teacher@example.test",
            password="Second-Password-71!",
        )
        TeachingEntitlement.objects.create(user=second_teacher, enabled=True)
        InstitutionMembership.objects.create(
            institution=self.org, user=second_teacher, role="teacher",
        )
        ClassMembership.objects.create(
            classroom=self.class_a, user=second_teacher, role="teacher",
        )
        with patch("classroom_access.services.secrets.randbelow", side_effect=[1234, 1234, 5678]):
            first = issue_teacher_daily_pin(
                coordinator=self.owner, institution=self.org,
                teacher=self.teacher, on_date=self.day,
            )
            second = issue_teacher_daily_pin(
                coordinator=self.owner, institution=self.org,
                teacher=second_teacher, on_date=self.day,
            )
        self.assertEqual(first["pin"], "1234")
        self.assertEqual(second["pin"], "5678")

    def test_shift_dates_are_institution_local_and_do_not_bind_rooms(self):
        # 00:45 UTC is 06:30 Asia/Kathmandu.
        morning = create_shift(
            coordinator=self.owner, classroom=self.class_a, label="Morning Management",
            local_date=self.day, opens_at=when(0, 45), closes_at=when(5, 25),
        )
        # 06:00 UTC is 11:45 Asia/Kathmandu. Different logical class,
        # even if the school operates both on one physical board.
        science = create_shift(
            coordinator=self.owner, classroom=self.class_b, label="Day Science",
            local_date=self.day, opens_at=when(6), closes_at=when(11, 30),
        )
        self.assertEqual(morning.status, ClassShift.Status.PLANNED)
        self.assertEqual(science.status, ClassShift.Status.PLANNED)
        self.assertNotEqual(morning.classroom_id, science.classroom_id)
        with self.assertRaises(ValidationError):
            create_shift(
                coordinator=self.owner, classroom=self.class_a, label="Overlapping",
                local_date=self.day, opens_at=when(1), closes_at=when(2),
            )
        with self.assertRaises(ValidationError):
            create_shift(
                coordinator=self.owner, classroom=self.class_a, label="Wrong date",
                local_date=date(2026, 11, 9), opens_at=when(5), closes_at=when(6),
            )

    def _shift_and_periods(self):
        shift = create_shift(
            coordinator=self.owner, classroom=self.class_a, label="Morning",
            local_date=self.day, opens_at=when(0, 45), closes_at=when(5, 25),
        )
        periods = [
            create_period(
                coordinator=self.owner, shift=shift, teacher=self.teacher,
                position=position, subject="Computer Science",
                starts_at=when(hour, minute),
                ends_at=when(end_hour, end_minute),
            )
            for position, hour, minute, end_hour, end_minute in [
                (1, 1, 0, 1, 45), (2, 1, 45, 2, 30), (3, 2, 30, 3, 15),
            ]
        ]
        return shift, periods

    def test_periods_are_scoped_and_overlaps_rejected(self):
        shift, periods = self._shift_and_periods()
        self.assertEqual(shift.periods.count(), 3)
        with self.assertRaises(ValidationError):
            create_period(
                coordinator=self.owner, shift=shift, teacher=self.teacher,
                position=1, subject="Duplicate number",
                starts_at=when(3, 15), ends_at=when(4),
            )
        with self.assertRaises(ValidationError):
            create_period(
                coordinator=self.owner, shift=shift, teacher=self.teacher,
                position=4, subject="Collision",
                starts_at=when(1, 30), ends_at=when(2),
            )
        self.assertEqual(periods[0].status, TeachingPeriod.Status.SCHEDULED)

    def test_form_encoded_period_position_normalizes_string_and_rejects_junk(self):
        shift = create_shift(
            coordinator=self.owner, classroom=self.class_a, label="Morning",
            local_date=self.day, opens_at=when(0, 45), closes_at=when(5, 25),
        )
        # The ordinary Django test client submits form fields as strings.
        accepted = create_period(
            coordinator=self.owner, shift=shift, teacher=self.teacher,
            position="1", subject="Computer Science",
            starts_at=when(1), ends_at=when(1, 45),
        )
        self.assertEqual(accepted.position, 1)
        for invalid in ("abc", "1.0", "31", "0", True, 1.0, None):
            with self.subTest(value=invalid), self.assertRaises(ValidationError):
                create_period(
                    coordinator=self.owner, shift=shift, teacher=self.teacher,
                    position=invalid, subject="Math",
                    starts_at=when(1, 45), ends_at=when(2, 30),
                )

    def test_extension_borrows_from_only_immediately_next_period(self):
        shift, periods = self._shift_and_periods()
        shift.status = ClassShift.Status.ACTIVE
        shift.save(update_fields=["status"])
        first, second, third = periods
        first.status = TeachingPeriod.Status.ACTIVE
        first.save(update_fields=["status"])

        borrow_next_period_minutes(period=first, minutes=10, minimum_next_minutes=30)
        for period in periods:
            period.refresh_from_db()
        self.assertEqual(first.effective_end_at, when(1, 55))
        self.assertEqual(second.effective_start_at, when(1, 55))
        self.assertEqual(second.effective_end_at, when(2, 30))
        self.assertEqual(third.effective_start_at, when(2, 30))
        self.assertEqual(third.effective_end_at, when(3, 15))
        with self.assertRaises(ValidationError):
            borrow_next_period_minutes(period=first, minutes=5)

    def test_extension_rejects_unacceptable_shortened_next_period(self):
        shift, periods = self._shift_and_periods()
        shift.status = ClassShift.Status.ACTIVE
        shift.save(update_fields=["status"])
        periods[0].status = TeachingPeriod.Status.ACTIVE
        periods[0].save(update_fields=["status"])
        with self.assertRaises(ValidationError):
            borrow_next_period_minutes(
                period=periods[0], minutes=10, minimum_next_minutes=40,
            )
        periods[1].refresh_from_db()
        self.assertEqual(periods[1].effective_start_at, when(1, 45))

    @override_settings(KAKSHYA_CLASSROOM_ACCESS_ENABLED=False)
    def test_feature_off_has_no_coordinator_api(self):
        self.client.force_login(self.owner)
        response = self.client.post(
            f"/api/institutions/{self.org.id}/classes/{self.class_a.id}/access-credential/",
            {},
        )
        self.assertEqual(response.status_code, 404)
        self.assertFalse(ClassAccount.objects.exists())

    @override_settings(KAKSHYA_CLASSROOM_ACCESS_ENABLED=True)
    def test_coordinator_apis_are_scoped_and_do_not_expose_personal_login(self):
        self.client.force_login(self.owner)
        credential = self.client.post(
            f"/api/institutions/{self.org.id}/classes/{self.class_a.id}/access-credential/",
            {},
        )
        self.assertEqual(credential.status_code, 201)
        self.assertTrue(credential.data["password"])
        self.assertEqual(credential["Cache-Control"], "private, no-store")
        daily = self.client.post(
            f"/api/institutions/{self.org.id}/classroom-pins/{self.teacher.id}/",
            {"local_date": self.day.isoformat()}, format="json",
        )
        self.assertEqual(daily.status_code, 201)
        self.assertEqual(len(daily.data["pin"]), 4)

        client = APIClient()
        client.force_authenticate(user=self.other)
        denied = client.post(
            f"/api/institutions/{self.org.id}/classes/{self.class_a.id}/access-credential/",
            {}, format="json",
        )
        self.assertEqual(denied.status_code, 403)

    @override_settings(KAKSHYA_CLASSROOM_ACCESS_ENABLED=True)
    def test_coordinator_handles_invalid_date_and_teacher_id_without_500(self):
        self.client.force_login(self.owner)
        issued = self.client.post(
            f"/api/institutions/{self.org.id}/classroom-pins/{self.teacher.id}/",
            {"local_date": "2026-99-99"}, format="json",
        )
        self.assertEqual(issued.status_code, 400)
        shift = create_shift(
            coordinator=self.owner, classroom=self.class_a,
            label="Morning", local_date=self.day,
            opens_at=when(0, 45), closes_at=when(5, 25),
        )
        period = self.client.post(
            f"/api/institutions/{self.org.id}/classes/{self.class_a.id}/class-shifts/{shift.id}/periods/",
            {"teacher_id": "not-a-uuid", "position": 1, "subject": "Computer Science",
             "starts_at": when(1).isoformat(), "ends_at": when(1, 45).isoformat()},
            format="json",
        )
        self.assertEqual(period.status_code, 400)

    @override_settings(KAKSHYA_CLASSROOM_ACCESS_ENABLED=True)
    def test_coordinator_can_prepare_shift_and_assign_eligible_teacher(self):
        self.client.force_login(self.owner)
        shift_response = self.client.post(
            f"/api/institutions/{self.org.id}/classes/{self.class_a.id}/class-shifts/",
            {
                "label": "Morning",
                "local_date": self.day.isoformat(),
                "opens_at": when(0, 45).isoformat(),
                "closes_at": when(5, 25).isoformat(),
            },
            format="json",
        )
        self.assertEqual(shift_response.status_code, 201, shift_response.data)
        shift_id = shift_response.data["id"]
        added = self.client.post(
            f"/api/institutions/{self.org.id}/classes/{self.class_a.id}/class-shifts/{shift_id}/periods/",
            {
                "teacher_id": str(self.teacher.id),
                "position": 1, "subject": "Computer Science",
                "starts_at": when(1).isoformat(),
                "ends_at": when(1, 45).isoformat(),
            },
            format="json",
        )
        self.assertEqual(added.status_code, 201, added.data)
        schedule = self.client.get(
            f"/api/institutions/{self.org.id}/classes/{self.class_a.id}/class-shifts/",
        )
        self.assertEqual(schedule.status_code, 200)
        self.assertEqual(len(schedule.data["shifts"][0]["periods"]), 1)
        self.assertEqual(
            schedule.data["shifts"][0]["periods"][0]["teacher_id"],
            str(self.teacher.id),
        )
