"""Isolated local tests for recurring school timetables and five-minute QR.

Only run Django tests against a disposable test DB. Never run manage.py
migrate against the user's persistent or deployed database for this feature.
"""
from datetime import date, datetime, time, timedelta, timezone as utc_timezone
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from classrooms.models import ClassMembership

from .models import ClassShift, RoomDeviceSession, TeachingPeriod, WeeklyRoutine
from .room_launch import paired_room_launch_ready, room_day_approved
from .room_services import room_from_cookie
from .test_room_pairing import RoomBoardPairingTests
from .weekly_routines import ensure_weekly_day


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
)
class WeeklyRoutineTests(TestCase):
    setUp_base = RoomBoardPairingTests.setUp
    create_room = RoomBoardPairingTests.create_room
    pair = RoomBoardPairingTests.pair

    def setUp(self):
        self.setUp_base()
        cache.clear()
        self.shift.status = ClassShift.Status.CANCELLED
        self.shift.save(update_fields=["status"])
        self.science_shift.status = ClassShift.Status.CANCELLED
        self.science_shift.save(update_fields=["status"])
        self.room = self.create_room([self.management])
        self.pair(self.room["pairing_code"])
        # Sunday 2026-11-08: local time 06:40. Class begins at 07:00.
        self.local_day = date(2026, 11, 8)
        self.start = datetime(2026, 11, 8, 1, 15, tzinfo=utc_timezone.utc)
        self.early = self.start - timedelta(minutes=6)
        self.five_minutes = self.start - timedelta(minutes=5)
        self.url = f"/api/institutions/{self.org.pk}/weekly-routines/"
        self.payload = {
            "class_id": str(self.management.pk),
            "room_id": self.room["room"]["id"],
            "teacher_id": str(self.teacher.pk),
            "subject": "Mathematics",
            "label": "Maths - Period 1",
            "weekdays": [6],
            "start_time": "07:00",
            "end_time": "07:50",
            "effective_from": self.local_day.isoformat(),
            "auto_prepare": True,
            "enabled": True,
        }

    def make(self, **changes):
        values = {**self.payload, **changes}
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            response = self.manager.post(self.url, values, format="json")
        return response

    def test_create_repeating_sunday_and_materialize_idempotently(self):
        created = self.make()
        self.assertEqual(created.status_code, 201, created.data)
        self.assertTrue(created.data["auto_prepare"])
        self.assertEqual(created.data["weekdays"], [6])
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            first = ensure_weekly_day(institution=self.org, now=self.early)
            second = ensure_weekly_day(institution=self.org, now=self.early)
        self.assertEqual((first, second), (1, 0))
        scheduled = ClassShift.objects.get(weekly_routine_id=created.data["id"])
        self.assertEqual(scheduled.local_date, self.local_day)
        self.assertEqual(scheduled.opens_at, self.start)
        self.assertEqual(scheduled.status, ClassShift.Status.PLANNED)
        period = TeachingPeriod.objects.get(shift=scheduled)
        self.assertEqual(period.teacher_id, self.teacher.pk)
        self.assertEqual(period.subject, "Mathematics")

    def test_weekly_rule_repeats_next_week_but_not_other_weekdays(self):
        created = self.make()
        self.assertEqual(created.status_code, 201, created.data)
        next_sunday = self.early + timedelta(days=7)
        next_monday = next_sunday + timedelta(days=1)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            self.assertEqual(ensure_weekly_day(institution=self.org, now=self.early), 1)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=next_sunday):
            self.assertEqual(ensure_weekly_day(institution=self.org, now=next_sunday), 1)
            self.assertEqual(ensure_weekly_day(institution=self.org, now=next_sunday), 0)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=next_monday):
            self.assertEqual(ensure_weekly_day(institution=self.org, now=next_monday), 0)
        self.assertEqual(list(ClassShift.objects.filter(
            weekly_routine_id=created.data["id"],
        ).order_by("local_date").values_list("local_date", flat=True)), [
            self.local_day, self.local_day + timedelta(days=7),
        ])

    def test_future_holiday_skips_only_that_week_and_later_weeks_still_repeat(self):
        created = self.make()
        self.assertEqual(created.status_code, 201)
        holiday = self.local_day + timedelta(days=7)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            response = self.manager.post(
                self.url + created.data["id"] + "/skip/",
                {"local_date": holiday.isoformat(), "reason": "School holiday"},
                format="json",
            )
        self.assertEqual(response.status_code, 201, response.data)
        week_two = self.early + timedelta(days=7)
        week_three = self.early + timedelta(days=14)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=week_two):
            self.assertEqual(ensure_weekly_day(institution=self.org, now=week_two), 0)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=week_three):
            self.assertEqual(ensure_weekly_day(institution=self.org, now=week_three), 1)
        self.assertFalse(ClassShift.objects.filter(
            weekly_routine_id=created.data["id"], local_date=holiday,
        ).exists())
        self.assertTrue(ClassShift.objects.filter(
            weekly_routine_id=created.data["id"], local_date=holiday + timedelta(days=7),
        ).exists())

    def test_non_overlapping_periods_share_the_room_without_duplicate_shifts(self):
        first = self.make()
        second = self.make(
            label="Second period", subject="English", start_time="08:00", end_time="09:00",
        )
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(second.status_code, 201, second.data)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            self.assertEqual(ensure_weekly_day(institution=self.org, now=self.early), 2)
            self.assertEqual(ensure_weekly_day(institution=self.org, now=self.early), 0)
        self.assertEqual(ClassShift.objects.filter(
            weekly_routine__in=[first.data["id"], second.data["id"]],
            local_date=self.local_day,
        ).count(), 2)
        self.assertEqual(TeachingPeriod.objects.filter(
            shift__weekly_routine__in=[first.data["id"], second.data["id"]],
        ).count(), 2)

    def test_board_automatically_prepares_at_five_minutes_not_six(self):
        self.assertEqual(self.make().status_code, 201)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            before = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(before.status_code, 200, before.data)
        row = next(item for item in before.data["shifts"] if item["label"] == self.payload["label"])
        self.assertTrue(row["auto_prepare"])
        self.assertFalse(row["coordinator_launch_ready"])
        session = RoomDeviceSession.objects.get(room_id=self.room["room"]["id"])
        shift = ClassShift.objects.get(pk=row["id"])
        self.assertFalse(paired_room_launch_ready(
            shift=shift, room_session=session, now=self.early,
        ))
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            blocked = self.board.post(
                f"/api/classroom-access/rooms/shifts/{shift.pk}/activation-challenge/",
                {}, format="json",
            )
        self.assertEqual(blocked.status_code, 403)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.five_minutes):
            ready = self.board.get("/api/classroom-access/rooms/lobby/")
        row = next(item for item in ready.data["shifts"] if item["id"] == str(shift.pk))
        self.assertTrue(row["coordinator_launch_ready"])
        self.assertTrue(paired_room_launch_ready(
            shift=shift, room_session=session, now=self.five_minutes,
        ))
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.five_minutes):
            qr = self.board.post(
                f"/api/classroom-access/rooms/shifts/{shift.pk}/activation-challenge/",
                {}, format="json",
            )
        self.assertEqual(qr.status_code, 201, qr.data)
        # An opening code is NOT approval and does not create a class lesson.
        self.assertFalse(room_day_approved(
            room_session=session, day=self.local_day, now=self.five_minutes,
        ))
        shift.refresh_from_db()
        self.assertEqual(shift.status, ClassShift.Status.PLANNED)

    def test_auto_prepare_blocks_qr_after_all_eligible_teachers_become_inactive(self):
        """Saving an unnamed recurring shift never bypasses roster changes."""
        created = self.make(teacher_id=None)
        self.assertEqual(created.status_code, 201, created.data)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            self.board.get("/api/classroom-access/rooms/lobby/")
        shift = ClassShift.objects.get(weekly_routine_id=created.data["id"])
        session = RoomDeviceSession.objects.get(room_id=self.room["room"]["id"])
        self.teacher.is_active = False
        self.teacher.save(update_fields=["is_active"])
        self.assertFalse(paired_room_launch_ready(
            shift=shift, room_session=session, now=self.five_minutes,
        ))
        with patch("classroom_access.weekly_routines.timezone.now",
                   return_value=self.five_minutes):
            lobby = self.board.get("/api/classroom-access/rooms/lobby/")
            challenge = self.board.post(
                f"/api/classroom-access/rooms/shifts/{shift.pk}/activation-challenge/",
                {}, format="json",
            )
        row = next(item for item in lobby.data["shifts"] if item["id"] == str(shift.pk))
        self.assertFalse(row["coordinator_launch_ready"])
        self.assertEqual(challenge.status_code, 403)

    def test_named_teacher_cannot_be_impersonated_by_another_assigned_teacher(self):
        self.assertEqual(self.make().status_code, 201)
        ClassMembership.objects.create(
            classroom=self.management, user=self.outsider, role="teacher",
        )
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.five_minutes):
            self.board.get("/api/classroom-access/rooms/lobby/")
            shift = ClassShift.objects.get(weekly_routine__label=self.payload["label"])
            qr = self.board.post(
                f"/api/classroom-access/rooms/shifts/{shift.pk}/activation-challenge/",
                {}, format="json",
            )
            self.assertEqual(qr.status_code, 201, qr.data)
            outsider = APIClient()
            outsider.force_login(self.outsider)
            denied = outsider.post(
                "/api/classroom-access/activation/preview/",
                {"challenge": qr.data["challenge"]}, format="json",
            )
        self.assertEqual(denied.status_code, 403)

    def test_skip_date_prevents_materialization_and_overrides_auto_prepare(self):
        made = self.make()
        self.assertEqual(made.status_code, 201)
        skip_url = self.url + made.data["id"] + "/skip/"
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            skipped = self.manager.post(
                skip_url, {"local_date": self.local_day.isoformat(), "reason": "Holiday"},
                format="json",
            )
        self.assertEqual(skipped.status_code, 201, skipped.data)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.five_minutes):
            board = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(board.status_code, 200, board.data)
        self.assertFalse(ClassShift.objects.filter(weekly_routine_id=made.data["id"]).exists())

    def test_coordinator_sees_blocked_recurring_slot_after_teacher_loses_access(self):
        created = self.make()
        self.assertEqual(created.status_code, 201, created.data)
        self.teacher.is_active = False
        self.teacher.save(update_fields=["is_active"])
        with patch("classroom_access.room_launch.timezone.now",
                   return_value=self.five_minutes):
            preview = self.manager.get(
                f"/api/institutions/{self.org.pk}/classroom-day/launch/",
            )
        self.assertEqual(preview.status_code, 200, preview.data)
        missing = next(
            entry for entry in preview.data["skipped"]
            if entry.get("routine_id") == created.data["id"]
        )
        self.assertEqual(missing["class_id"], str(self.management.pk))
        self.assertIn("no longer eligible", missing["reason"])
        self.assertFalse(ClassShift.objects.filter(
            weekly_routine_id=created.data["id"],
        ).exists())

    def test_room_conflict_and_ineligible_teacher_rejected(self):
        self.assertEqual(self.make().status_code, 201)
        clash = self.make(label="Second class", start_time="07:30", end_time="08:15")
        self.assertEqual(clash.status_code, 400, clash.data)
        wrong_room = self.make(room_id="00000000-0000-0000-0000-000000000001")
        self.assertEqual(wrong_room.status_code, 400)
        alien_teacher = self.make(teacher_id=str(self.outsider.pk))
        self.assertEqual(alien_teacher.status_code, 400)
        invalid_days = self.make(weekdays=[6, 6])
        self.assertEqual(invalid_days.status_code, 400)
        invalid_time = self.make(start_time="10:00", end_time="08:00")
        self.assertEqual(invalid_time.status_code, 400)

    def test_teacher_cannot_manage_or_skip_recurring_routine(self):
        created = self.make()
        self.assertEqual(created.status_code, 201)
        teacher = APIClient()
        teacher.force_login(self.teacher)
        self.assertEqual(teacher.get(self.url).status_code, 403)
        self.assertEqual(teacher.post(self.url, self.payload, format="json").status_code, 403)
        self.assertEqual(teacher.post(
            self.url + created.data["id"] + "/skip/",
            {"local_date": self.local_day.isoformat()}, format="json",
        ).status_code, 403)

    def test_edits_are_revision_checked_and_preserve_existing_day(self):
        created = self.make()
        self.assertEqual(created.status_code, 201)
        path = self.url + created.data["id"] + "/"
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            conflict = self.manager.patch(
                path, {**self.payload, "revision": 5}, format="json",
            )
        self.assertEqual(conflict.status_code, 400, conflict.data)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            updated = self.manager.patch(
                path, {**self.payload, "label": "New name", "revision": 0}, format="json",
            )
        self.assertEqual(updated.status_code, 200, updated.data)
        self.assertEqual(updated.data["revision"], 1)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.five_minutes):
            self.board.get("/api/classroom-access/rooms/lobby/")
            forbidden = self.manager.patch(
                path, {**self.payload, "revision": 1}, format="json",
            )
        self.assertEqual(forbidden.status_code, 400, forbidden.data)

    def test_no_second_duplicate_for_canceled_occurrence(self):
        made = self.make()
        self.assertEqual(made.status_code, 201)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            ensure_weekly_day(institution=self.org, now=self.early)
            shift = ClassShift.objects.get(weekly_routine_id=made.data["id"])
            skipped = self.manager.post(
                self.url + made.data["id"] + "/skip/",
                {"local_date": self.local_day.isoformat()}, format="json",
            )
        self.assertEqual(skipped.status_code, 201, skipped.data)
        shift.refresh_from_db()
        self.assertEqual(shift.status, ClassShift.Status.CANCELLED)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.five_minutes):
            ensure_weekly_day(institution=self.org, now=self.five_minutes)
        self.assertEqual(ClassShift.objects.filter(weekly_routine_id=made.data["id"]).count(), 1)
