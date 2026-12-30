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

from .models import (
    ClassShift, RoomDeviceSession, TeachingPeriod, WeeklyRoutine, WeeklyRoutinePeriod,
    WeeklyRoutineDayOverride, WeeklyRoutineSkip,
)
from .room_launch import _key, paired_room_launch_ready, room_day_approved
from .room_services import room_from_cookie
from .test_room_pairing import RoomBoardPairingTests
from .weekly_routines import ensure_weekly_day, missing_weekly_occurrences


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
    KAKSHYA_WEEKLY_DAY_OVERRIDES_ENABLED=True,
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

    def test_materialized_day_poll_uses_bounded_candidate_queries(self):
        first = self.make()
        second = self.make(
            label="Second period", subject="English",
            start_time="08:00", end_time="09:00",
        )
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(second.status_code, 201, second.data)
        self.assertEqual(ensure_weekly_day(institution=self.org, now=self.early), 2)
        # Cancellation is still a recorded occurrence, never a missing one.
        ClassShift.objects.filter(weekly_routine_id=first.data["id"]).update(
            status=ClassShift.Status.CANCELLED,
        )
        with self.assertNumQueries(2):
            self.assertEqual(ensure_weekly_day(institution=self.org, now=self.early), 0)
        with self.assertNumQueries(1):
            self.assertEqual(missing_weekly_occurrences(institution=self.org, now=self.early), [])
        self.assertEqual(ClassShift.objects.filter(
            weekly_routine_id__in=[first.data["id"], second.data["id"]],
            local_date=self.local_day,
        ).count(), 2)
        # The same rules can still materialize on the next Sunday.
        self.assertEqual(ensure_weekly_day(
            institution=self.org, now=self.early + timedelta(days=7),
        ), 2)

    def test_skipped_day_poll_uses_bounded_candidate_queries(self):
        created = self.make()
        self.assertEqual(created.status_code, 201, created.data)
        holiday = self.local_day + timedelta(days=7)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            response = self.manager.post(
                self.url + created.data["id"] + "/skip/",
                {"local_date": holiday.isoformat(), "reason": "School holiday"},
                format="json",
            )
        self.assertEqual(response.status_code, 201, response.data)
        now = self.early + timedelta(days=7)
        with self.assertNumQueries(2):
            self.assertEqual(ensure_weekly_day(institution=self.org, now=now), 0)
        with self.assertNumQueries(1):
            self.assertEqual(missing_weekly_occurrences(institution=self.org, now=now), [])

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

    def test_board_automatically_prepares_at_ten_minutes_not_eleven(self):
        self.assertEqual(self.make().status_code, 201)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.start - timedelta(minutes=11)):
            before = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(before.status_code, 200, before.data)
        row = next(item for item in before.data["shifts"] if item["label"] == self.payload["label"])
        self.assertTrue(row["auto_prepare"])
        self.assertFalse(row["coordinator_launch_ready"])
        session = RoomDeviceSession.objects.get(room_id=self.room["room"]["id"])
        shift = ClassShift.objects.get(pk=row["id"])
        self.assertFalse(paired_room_launch_ready(
            shift=shift, room_session=session, now=self.start - timedelta(minutes=11),
        ))
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.start - timedelta(minutes=11)):
            blocked = self.board.post(
                f"/api/classroom-access/rooms/shifts/{shift.pk}/activation-challenge/",
                {}, format="json",
            )
        self.assertEqual(blocked.status_code, 403)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.start - timedelta(minutes=10)):
            ready = self.board.get("/api/classroom-access/rooms/lobby/")
        row = next(item for item in ready.data["shifts"] if item["id"] == str(shift.pk))
        self.assertTrue(row["coordinator_launch_ready"])
        self.assertTrue(paired_room_launch_ready(
            shift=shift, room_session=session, now=self.start - timedelta(minutes=10),
        ))
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.start - timedelta(minutes=10)):
            qr = self.board.post(
                f"/api/classroom-access/rooms/shifts/{shift.pk}/activation-challenge/",
                {}, format="json",
            )
        self.assertEqual(qr.status_code, 201, qr.data)
        # An opening code is NOT approval and does not create a class lesson.
        self.assertFalse(room_day_approved(
            room_session=session, day=self.local_day, now=self.start - timedelta(minutes=10),
        ))
        shift.refresh_from_db()
        self.assertEqual(shift.status, ClassShift.Status.PLANNED)

    def test_manual_weekly_launch_rejects_other_paired_room_and_stale_intent(self):
        created = self.make(auto_prepare=False)
        self.assertEqual(created.status_code, 201, created.data)
        other = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/",
            {"name": "Room 202", "class_ids": [str(self.management.pk)]},
            format="json",
        )
        self.assertEqual(other.status_code, 201, other.data)
        self.pair(other.data["pairing_code"])
        ensure_weekly_day(institution=self.org, now=self.early)
        shift = ClassShift.objects.get(weekly_routine_id=created.data["id"])
        wrong_id = other.data["room"]["id"]
        right_id = self.room["room"]["id"]
        wrong = RoomDeviceSession.objects.get(room_id=wrong_id, revoked_at__isnull=True)
        right = RoomDeviceSession.objects.get(room_id=right_id, revoked_at__isnull=True)

        def launch(room_id):
            with patch("classroom_access.room_launch.timezone.now", return_value=self.early):
                return self.manager.post(
                    f"/api/institutions/{self.org.pk}/room-devices/{room_id}/shifts/{shift.pk}/launch/",
                    {}, format="json",
                )

        denied = launch(wrong_id)
        self.assertEqual(denied.status_code, 400, denied.data)
        self.assertIsNone(cache.get(_key(shift.pk, wrong.pk)))
        # Simulate a pre-fix cached intent: readiness must still fail closed.
        cache.set(_key(shift.pk, wrong.pk), shift.revision, timeout=60)
        self.assertFalse(paired_room_launch_ready(shift=shift, room_session=wrong, now=self.early))
        accepted = launch(right_id)
        self.assertEqual(accepted.status_code, 202, accepted.data)
        self.assertTrue(paired_room_launch_ready(shift=shift, room_session=right, now=self.early))
        from .room_services import room_shifts_today
        # The old unbound, cancelled fixture is public cancellation metadata,
        # not a launchable weekly occurrence. Exact room isolation still applies.
        wrong_rows = room_shifts_today(session=wrong, now=self.early)
        right_rows = room_shifts_today(session=right, now=self.early)
        cancelled = (str(self.shift.pk), ClassShift.Status.CANCELLED)
        self.assertEqual([(row["id"], row["status"]) for row in wrong_rows], [cancelled])
        self.assertCountEqual([(row["id"], row["status"]) for row in right_rows],
                              [cancelled, (str(shift.pk), ClassShift.Status.PLANNED)])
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


    def test_multi_period_shift_creates_one_shift_and_two_teacher_periods(self):
        ClassMembership.objects.create(
            classroom=self.management, user=self.outsider, role="teacher",
        )
        entries = [
            {
                "teacher_id": str(self.teacher.pk), "subject": "Mathematics",
                "weekdays": [6], "start_time": "07:10", "end_time": "07:30",
            },
            {
                "teacher_id": str(self.outsider.pk), "subject": "Science",
                "weekdays": [6], "start_time": "07:30", "end_time": "07:50",
            },
        ]
        result = self.make(
            teacher_id=None, label="Morning shift", periods=entries,
        )
        self.assertEqual(result.status_code, 201, result.data)
        self.assertEqual(len(result.data["periods"]), 2)
        rule = WeeklyRoutine.objects.get(pk=result.data["id"])
        self.assertEqual(WeeklyRoutinePeriod.objects.filter(routine=rule).count(), 2)
        with patch("classroom_access.weekly_routines.timezone.now",
                   return_value=self.start):
            self.assertEqual(ensure_weekly_day(institution=self.org, now=self.start), 1)
            self.assertEqual(ensure_weekly_day(institution=self.org, now=self.start), 0)
        shift = ClassShift.objects.get(weekly_routine=rule)
        periods = list(TeachingPeriod.objects.filter(shift=shift).order_by("position"))
        self.assertEqual(len(periods), 2)
        self.assertEqual(
            [(p.teacher_id, p.subject) for p in periods],
            [(self.teacher.pk, "Mathematics"), (self.outsider.pk, "Science")],
        )
        self.assertEqual(periods[0].scheduled_start_at, self.start + timedelta(minutes=10))
        self.assertEqual(periods[1].scheduled_start_at, self.start + timedelta(minutes=30))
        self.assertEqual(shift.opens_at, self.start)
        # Admin shift begins at 07:00; first teaching period begins at 07:10.
        # QR opens ten minutes before the first teaching period, at 07:00.
        with patch("classroom_access.room_services.timezone.now",
                   return_value=self.start - timedelta(minutes=1)):
            before = self.board.get("/api/classroom-access/rooms/lobby/")
        before_row = next(x for x in before.data["shifts"] if x["id"] == str(shift.pk))
        self.assertFalse(before_row["coordinator_launch_ready"])
        with patch("classroom_access.room_services.timezone.now",
                   return_value=self.start):
            at_ready = self.board.get("/api/classroom-access/rooms/lobby/")
        ready_row = next(x for x in at_ready.data["shifts"] if x["id"] == str(shift.pk))
        self.assertTrue(ready_row["coordinator_launch_ready"])
        self.assertEqual(
            ready_row["auto_ready_at"], periods[0].scheduled_start_at - timedelta(minutes=10),
        )

    def test_reject_overlap_and_out_of_shift_but_allow_repeated_teachers(self):
        self.assertEqual(self.make(
            teacher_id=None, periods=[{
                "teacher_id": str(self.teacher.pk), "subject": "Maths",
                "weekdays": [6], "start_time": "06:59", "end_time": "07:20",
            }],
        ).status_code, 400)
        self.assertEqual(self.make(
            teacher_id=None, periods=[
                {
                    "teacher_id": str(self.teacher.pk), "subject": "Maths",
                    "weekdays": [6], "start_time": "07:00", "end_time": "07:30",
                },
                {
                    "teacher_id": str(self.teacher.pk), "subject": "English",
                    "weekdays": [6], "start_time": "07:25", "end_time": "07:50",
                },
            ],
        ).status_code, 400)
        repeated = self.make(
            teacher_id=None, periods=[
                {
                    "teacher_id": str(self.teacher.pk), "subject": "Maths",
                    "weekdays": [6], "start_time": "07:00", "end_time": "07:25",
                },
                {
                    "teacher_id": str(self.teacher.pk), "subject": "English",
                    "weekdays": [6], "start_time": "07:25", "end_time": "07:50",
                },
            ],
        )
        self.assertEqual(repeated.status_code, 201, repeated.data)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            ensure_weekly_day(institution=self.org, now=self.early)
        shift = ClassShift.objects.get(weekly_routine_id=repeated.data["id"])
        self.assertEqual(
            list(shift.periods.order_by("position").values_list("teacher_id", flat=True)),
            [self.teacher.pk, self.teacher.pk],
        )
        self.assertEqual(self.make(
            teacher_id=None, weekdays=[6, 0], periods=[{
                "teacher_id": str(self.teacher.pk), "subject": "Maths",
                "weekdays": [6], "start_time": "07:00", "end_time": "07:50",
            }],
        ).status_code, 400)


    def test_eight_periods_can_repeat_one_teacher_across_a_full_morning(self):
        ClassMembership.objects.create(
            classroom=self.management, user=self.outsider, role="teacher",
        )
        next_sunday = self.local_day + timedelta(days=7)
        starts = ["06:30", "07:10", "07:50", "08:30", "09:10", "09:50", "10:30", "11:10"]
        ends = ["07:10", "07:50", "08:30", "09:10", "09:50", "10:30", "11:10", "11:50"]
        subjects = ["Maths", "English", "Maths", "Science", "Maths", "History", "Maths", "Computer"]
        periods = [
            {
                "teacher_id": str(self.teacher.pk if i % 2 == 0 else self.outsider.pk),
                "subject": subjects[i], "start_time": starts[i], "end_time": ends[i],
                "weekdays": [6],
            }
            for i in range(8)
        ]
        made = self.make(
            teacher_id=None, label="Morning classes",
            start_time="06:30", end_time="11:50",
            effective_from=next_sunday.isoformat(), periods=periods,
        )
        self.assertEqual(made.status_code, 201, made.data)
        first = self.start + timedelta(days=7, minutes=-30)
        with patch("classroom_access.weekly_routines.timezone.now",
                   return_value=first - timedelta(minutes=10)):
            self.assertEqual(ensure_weekly_day(
                institution=self.org, now=first - timedelta(minutes=10)), 1)
        shift = ClassShift.objects.get(weekly_routine_id=made.data["id"])
        dated = list(shift.periods.order_by("position"))
        self.assertEqual(len(dated), 8)
        self.assertEqual(dated[0].scheduled_start_at, first)
        self.assertEqual(dated[1].scheduled_start_at, first + timedelta(minutes=40))
        self.assertEqual(dated[0].teacher_id, dated[2].teacher_id)
        self.assertEqual(dated[0].teacher_id, dated[4].teacher_id)
        self.assertEqual(dated[0].teacher_id, dated[6].teacher_id)
        self.assertEqual(dated[-1].subject, "Computer")

    def test_teacher_returns_for_later_period_using_a_new_saved_board_turn(self):
        from teaching.models import TeachingSession, ClassMemory
        from .models import ShiftTeacherPinUse, ShiftTeachingState
        from .board_materials import current_board_material_owner

        ClassMembership.objects.create(
            classroom=self.management, user=self.outsider, role="teacher",
        )
        made = self.make(
            teacher_id=None, label="Morning lessons",
            start_time="07:00", end_time="08:30",
            periods=[
                {
                    "teacher_id": str(self.teacher.pk), "subject": "Mathematics",
                    "weekdays": [6], "start_time": "07:00", "end_time": "07:30",
                },
                {
                    "teacher_id": str(self.outsider.pk), "subject": "English",
                    "weekdays": [6], "start_time": "07:30", "end_time": "08:00",
                },
                {
                    "teacher_id": str(self.teacher.pk), "subject": "Computer",
                    "weekdays": [6], "start_time": "08:00", "end_time": "08:30",
                },
            ],
        )
        self.assertEqual(made.status_code, 201, made.data)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            self.assertEqual(ensure_weekly_day(institution=self.org, now=self.early), 1)
        shift = ClassShift.objects.get(weekly_routine_id=made.data["id"])
        qr_at = self.start - timedelta(minutes=10)
        with patch("classroom_access.room_services.timezone.now", return_value=qr_at), patch(
            "classroom_access.lobby_services.timezone.now", return_value=qr_at,
        ), patch("classroom_access.weekly_routines.timezone.now", return_value=qr_at):
            challenge = self.board.post(
                f"/api/classroom-access/rooms/shifts/{shift.pk}/activation-challenge/",
                {}, format="json",
            )
            self.assertEqual(challenge.status_code, 201, challenge.data)
            approval = self.phone.post(
                "/api/classroom-access/activation/approve/",
                {"challenge": challenge.data["challenge"], "confirm": True},
                format="json",
            )
        self.assertEqual(approval.status_code, 200, approval.data)

        pins = {}
        for teacher in (self.teacher, self.outsider):
            response = self.manager.post(
                f"/api/institutions/{self.org.pk}/classroom-pins/{teacher.pk}/",
                {"local_date": self.local_day.isoformat()}, format="json",
            )
            self.assertEqual(response.status_code, 201, response.data)
            pins[teacher.pk] = response.data["pin"]

        def claim(teacher, when, pin=None):
            with patch("classroom_access.teaching_services.timezone.now",
                       return_value=when):
                return self.board.post(
                    f"/api/classroom-access/shifts/{shift.pk}/teaching/start/",
                    {"teacher_id": str(teacher.pk),
                     "pin": pin if pin is not None else pins[teacher.pk]},
                    format="json",
                )

        def finish(when):
            with patch("classroom_access.board_materials.timezone.now", return_value=when):
                restored = self.board.get(f"/api/classroom-access/shifts/{shift.pk}/teaching/memory/")
            self.assertEqual(restored.status_code, 200, restored.data)
            payload = {
                "expected_revision": restored.data["revision"],
                "expected_session_id": restored.data["session_id"],
                "snapshot": {
                    "boards": [{"id": "board-1", "name": "Whiteboard 1",
                                "backgroundStyle": "grid", "strokes": []}],
                    "pages": [],
                    "visits": [{"kind": "whiteboard", "id": "board-1"}],
                    "stage": {"mode": "whiteboard", "id": "board-1", "page": 1},
                },
            }
            with patch("classroom_access.board_materials.timezone.now",
                       return_value=when):
                response = self.board.post(
                    f"/api/classroom-access/shifts/{shift.pk}/teaching/memory/finish/",
                    payload, format="json",
                )
            self.assertEqual(response.status_code, 201, response.data)

        first = claim(self.teacher, self.start - timedelta(minutes=9))
        self.assertEqual(first.status_code, 200, first.data)
        self.assertEqual(shift.periods.get(position=1).status, TeachingPeriod.Status.ACTIVE)
        finish(self.start + timedelta(minutes=12))
        self.assertEqual(shift.periods.get(position=1).status, TeachingPeriod.Status.COMPLETED)
        # A saved period can be restarted before its scheduled end.
        repeat_same_slot = claim(self.teacher, self.start + timedelta(minutes=15))
        self.assertEqual(repeat_same_slot.status_code, 200, repeat_same_slot.data)
        finish(self.start + timedelta(minutes=18))
        second = claim(self.outsider, self.start + timedelta(minutes=35))
        self.assertEqual(second.status_code, 200, second.data)
        finish(self.start + timedelta(minutes=40))
        # The first teacher returns at 08:05, to a different scheduled period.
        third_at = self.start + timedelta(minutes=65)
        session = RoomDeviceSession.objects.get(room_id=self.room["room"]["id"])
        with patch("classroom_access.room_services.timezone.now", return_value=third_at), patch(
            "classroom_access.weekly_routines.timezone.now", return_value=third_at,
        ):
            lobby = self.board.get("/api/classroom-access/rooms/lobby/")
        self.assertEqual(lobby.status_code, 200, lobby.data)
        row = next(item for item in lobby.data["shifts"] if item["id"] == str(shift.pk))
        name = next(item for item in row["teachers"]
                    if item["id"] == str(self.teacher.pk))
        self.assertTrue(name["used_today"])
        self.assertTrue(name["available_now"])
        self.assertTrue(name["can_start_now"])
        # PIN rotation does not create another PinUse row or bypass revocation.
        old_pin = pins[self.teacher.pk]
        rotated = self.manager.post(
            f"/api/institutions/{self.org.pk}/classroom-pins/{self.teacher.pk}/",
            {"local_date": self.local_day.isoformat()}, format="json",
        )
        self.assertEqual(rotated.status_code, 201, rotated.data)
        pins[self.teacher.pk] = rotated.data["pin"]
        self.assertNotEqual(pins[self.teacher.pk], old_pin)
        denied_old_pin = claim(self.teacher, third_at, pin=old_pin)
        self.assertEqual(denied_old_pin.status_code, 403)
        third = claim(self.teacher, third_at)
        self.assertEqual(third.status_code, 200, third.data)
        self.assertEqual(
            ShiftTeacherPinUse.objects.filter(shift=shift, teacher=self.teacher).count(), 1,
        )
        self.assertEqual(
            TeachingSession.objects.filter(classroom=self.management).count(), 4,
        )
        self.assertEqual(shift.periods.get(position=3).status, TeachingPeriod.Status.ACTIVE)
        with patch("classroom_access.board_materials.timezone.now",
                   return_value=third_at + timedelta(minutes=1)):
            owner_shift, owner_teacher = current_board_material_owner(
                shift_id=shift.pk, board={"room_session": session},
            )
        self.assertEqual(owner_shift.pk, shift.pk)
        self.assertEqual(owner_teacher.pk, self.teacher.pk)
        finish(third_at + timedelta(minutes=5))
        self.assertEqual(
            list(shift.periods.order_by("position").values_list("status", flat=True)),
            [TeachingPeriod.Status.COMPLETED] * 3,
        )
        self.assertEqual(ClassMemory.objects.filter(classroom=self.management).count(), 4)
        last = shift.periods.get(position=3)
        self.assertIn("Computer", last.teaching_session.class_memory.title)
        denied_again = claim(self.teacher, self.start + timedelta(minutes=150))
        self.assertIn(denied_again.status_code, [400, 403])

    def test_period_edit_does_not_rewrite_materialized_lessons(self):
        initial = self.make(
            teacher_id=None, label="Morning shift", periods=[{
                "teacher_id": str(self.teacher.pk), "subject": "Maths",
                "weekdays": [6], "start_time": "07:00", "end_time": "07:50",
            }],
        )
        self.assertEqual(initial.status_code, 201, initial.data)
        with patch("classroom_access.weekly_routines.timezone.now",
                   return_value=self.early):
            self.assertEqual(ensure_weekly_day(institution=self.org, now=self.early), 1)
            changed = self.manager.patch(
                self.url + initial.data["id"] + "/",
                {**self.payload, "label": "Changed shift", "revision": 0,
                 "teacher_id": None, "periods": [{
                     "teacher_id": str(self.teacher.pk), "subject": "English",
                     "weekdays": [6], "start_time": "07:00", "end_time": "07:50",
                 }]},
                format="json",
            )
        self.assertEqual(changed.status_code, 400, changed.data)
        shift = ClassShift.objects.get(weekly_routine_id=initial.data["id"])
        self.assertEqual(shift.label, "Morning shift")
        self.assertEqual(
            list(shift.periods.values_list("subject", flat=True)), ["Maths"],
        )


    def test_auto_qr_blocks_after_a_grouped_period_teacher_loses_access(self):
        ClassMembership.objects.create(
            classroom=self.management, user=self.outsider, role="teacher",
        )
        made = self.make(teacher_id=None, label="Morning shift", periods=[
            {
                "teacher_id": str(self.teacher.pk), "subject": "Maths",
                "weekdays": [6], "start_time": "07:00", "end_time": "07:25",
            },
            {
                "teacher_id": str(self.outsider.pk), "subject": "Science",
                "weekdays": [6], "start_time": "07:25", "end_time": "07:50",
            },
        ])
        self.assertEqual(made.status_code, 201, made.data)
        with patch("classroom_access.weekly_routines.timezone.now",
                   return_value=self.early):
            ensure_weekly_day(institution=self.org, now=self.early)
        shift = ClassShift.objects.get(weekly_routine_id=made.data["id"])
        session = RoomDeviceSession.objects.get(room_id=self.room["room"]["id"])
        self.outsider.is_active = False
        self.outsider.save(update_fields=["is_active"])
        self.assertFalse(paired_room_launch_ready(
            shift=shift, room_session=session, now=self.five_minutes,
        ))
        with patch("classroom_access.room_launch.timezone.now",
                   return_value=self.five_minutes):
            preview = self.manager.get(
                f"/api/institutions/{self.org.pk}/classroom-day/launch/",
            )
        self.assertEqual(preview.status_code, 200, preview.data)
        skipped = next(
            item for item in preview.data["skipped"]
            if item.get("shift_id") == str(shift.pk)
        )
        self.assertIn("lost class access", skipped["reason"])


    def test_weekly_weekday_has_different_periods_next_week_too(self):
        ClassMembership.objects.create(
            classroom=self.management, user=self.outsider, role="teacher",
        )
        made = self.make(
            label="Morning shift", teacher_id=None, weekdays=[6, 0],
            periods=[
                {
                    "teacher_id": str(self.teacher.pk), "subject": "Sunday maths",
                    "weekdays": [6], "start_time": "07:00", "end_time": "07:50",
                },
                {
                    "teacher_id": str(self.outsider.pk), "subject": "Monday physics",
                    "weekdays": [0], "start_time": "07:00", "end_time": "07:50",
                },
            ],
        )
        self.assertEqual(made.status_code, 201, made.data)
        for weekday_offset, expected in [
            (0, "Sunday maths"), (1, "Monday physics"),
            (7, "Sunday maths"), (8, "Monday physics"),
        ]:
            now = self.early + timedelta(days=weekday_offset)
            with patch("classroom_access.weekly_routines.timezone.now", return_value=now):
                self.assertEqual(ensure_weekly_day(institution=self.org, now=now), 1)
            shift = ClassShift.objects.get(
                weekly_routine_id=made.data["id"],
                local_date=self.local_day + timedelta(days=weekday_offset),
            )
            self.assertEqual(
                list(shift.periods.values_list("subject", flat=True)), [expected],
            )

    def test_date_override_changes_only_one_occurrence(self):
        ClassMembership.objects.create(
            classroom=self.management, user=self.outsider, role="teacher",
        )
        made = self.make()
        self.assertEqual(made.status_code, 201, made.data)
        next_week = self.local_day + timedelta(days=7)
        path = self.url + made.data["id"] + "/date-change/"
        payload = {
            "local_date": next_week.isoformat(),
            "label": "Special Sunday",
            "start_time": "08:00", "end_time": "09:00",
            "reason": "Substitute teacher",
            "periods": [{
                "teacher_id": str(self.outsider.pk),
                "subject": "Special science",
                "start_time": "08:10", "end_time": "08:50",
            }],
        }
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            saved = self.manager.post(path, payload, format="json")
        self.assertEqual(saved.status_code, 200, saved.data)
        self.assertEqual(saved.data["revision"], 0)
        self.assertEqual(WeeklyRoutineDayOverride.objects.count(), 1)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            listed = self.manager.get(self.url)
        self.assertEqual(listed.status_code, 200, listed.data)
        self.assertEqual(len(listed.data["routines"][0]["date_overrides"]), 1)
        changed_time = self.early + timedelta(days=7)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=changed_time):
            self.assertEqual(ensure_weekly_day(institution=self.org, now=changed_time), 1)
            self.assertEqual(ensure_weekly_day(institution=self.org, now=changed_time), 0)
        adjusted = ClassShift.objects.get(
            weekly_routine_id=made.data["id"], local_date=next_week,
        )
        self.assertEqual(adjusted.label, "Special Sunday")
        self.assertEqual(adjusted.opens_at, self.start + timedelta(days=7, hours=1))
        self.assertEqual(
            list(adjusted.periods.values_list("teacher_id", "subject")),
            [(self.outsider.pk, "Special science")],
        )
        with patch("classroom_access.weekly_routines.timezone.now",
                   return_value=self.early + timedelta(days=14)):
            self.assertEqual(ensure_weekly_day(
                institution=self.org, now=self.early + timedelta(days=14),
            ), 1)
        regular = ClassShift.objects.get(
            weekly_routine_id=made.data["id"],
            local_date=self.local_day + timedelta(days=14),
        )
        self.assertEqual(regular.label, self.payload["label"])
        self.assertEqual(
            list(regular.periods.values_list("teacher_id", "subject")),
            [(self.teacher.pk, "Mathematics")],
        )

    def test_override_updates_pending_shift_and_restore_resets_its_periods(self):
        made = self.make()
        self.assertEqual(made.status_code, 201, made.data)
        target_day = self.local_day + timedelta(days=7)
        next_early = self.early + timedelta(days=7)
        path = self.url + made.data["id"] + "/date-change/"
        with patch("classroom_access.weekly_routines.timezone.now", return_value=next_early):
            self.assertEqual(ensure_weekly_day(
                institution=self.org, now=next_early,
            ), 1)
            adjusted = self.manager.post(path, {
                "local_date": target_day.isoformat(), "label": "Special Sunday",
                "start_time": "08:00", "end_time": "09:00",
                "periods": [{
                    "teacher_id": str(self.teacher.pk), "subject": "Science",
                    "start_time": "08:00", "end_time": "08:50",
                }],
            }, format="json")
        self.assertEqual(adjusted.status_code, 200, adjusted.data)
        shift = ClassShift.objects.get(
            weekly_routine_id=made.data["id"], local_date=target_day,
        )
        self.assertEqual(shift.label, "Special Sunday")
        self.assertEqual(list(shift.periods.values_list(
            "subject", flat=True,
        )), ["Science"])
        with patch("classroom_access.weekly_routines.timezone.now", return_value=next_early):
            restored = self.manager.delete(path, {
                "local_date": target_day.isoformat(), "revision": adjusted.data["revision"],
            }, format="json")
        self.assertEqual(restored.status_code, 200, restored.data)
        shift.refresh_from_db()
        self.assertEqual(shift.label, self.payload["label"])
        self.assertEqual(shift.opens_at, self.start + timedelta(days=7))
        self.assertEqual(
            list(shift.periods.values_list("subject", flat=True)), ["Mathematics"],
        )
        self.assertFalse(WeeklyRoutineDayOverride.objects.exists())

    def test_one_day_exception_rejects_started_shift_and_teacher_cannot_write(self):
        made = self.make()
        self.assertEqual(made.status_code, 201, made.data)
        path = self.url + made.data["id"] + "/date-change/"
        payload = {
            "local_date": self.local_day.isoformat(),
            "label": "One-time change",
            "start_time": "07:00", "end_time": "07:50",
            "periods": [{
                "teacher_id": str(self.teacher.pk), "subject": "Maths",
                "start_time": "07:00", "end_time": "07:50",
            }],
        }
        person = APIClient()
        person.force_login(self.teacher)
        self.assertEqual(person.post(path, payload, format="json").status_code, 403)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.start):
            rejected = self.manager.post(path, payload, format="json")
        self.assertEqual(rejected.status_code, 400, rejected.data)
        self.assertFalse(WeeklyRoutineDayOverride.objects.exists())


    def test_default_off_date_changes_do_not_query_the_new_table(self):
        created = self.make()
        self.assertEqual(created.status_code, 201, created.data)
        path = self.url + created.data["id"] + "/date-change/"
        with override_settings(KAKSHYA_WEEKLY_DAY_OVERRIDES_ENABLED=False), patch(
            "classroom_access.weekly_routines.WeeklyRoutineDayOverride.objects.filter",
            side_effect=AssertionError("Disabled date overrides must not query the new table"),
        ):
            listed = self.manager.get(self.url)
            self.assertEqual(listed.status_code, 200, listed.data)
            self.assertFalse(listed.data["routines"][0]["date_changes_available"])
            denied = self.manager.post(path, {}, format="json")
            self.assertEqual(denied.status_code, 400, denied.data)
            with patch("classroom_access.weekly_routines.timezone.now",
                       return_value=self.early):
                self.assertEqual(ensure_weekly_day(
                    institution=self.org, now=self.early,
                ), 1)

    def test_one_day_substitute_can_open_when_original_teacher_loses_eligibility(self):
        ClassMembership.objects.create(
            classroom=self.management, user=self.outsider, role="teacher",
        )
        made = self.make()
        self.assertEqual(made.status_code, 201, made.data)
        target = self.local_day + timedelta(days=7)
        path = self.url + made.data["id"] + "/date-change/"
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            saved = self.manager.post(path, {
                "local_date": target.isoformat(), "label": "Substitute Sunday",
                "start_time": "07:00", "end_time": "07:50",
                "periods": [{
                    "teacher_id": str(self.outsider.pk), "subject": "Guest maths",
                    "start_time": "07:00", "end_time": "07:50",
                }],
            }, format="json")
        self.assertEqual(saved.status_code, 200, saved.data)
        self.teacher.is_active = False
        self.teacher.save(update_fields=["is_active"])
        next_early = self.early + timedelta(days=7)
        next_five = self.five_minutes + timedelta(days=7)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=next_early):
            self.assertEqual(ensure_weekly_day(
                institution=self.org, now=next_early,
            ), 1)
        shift = ClassShift.objects.get(weekly_routine_id=made.data["id"])
        room_session = RoomDeviceSession.objects.get(
            room_id=self.room["room"]["id"],
        )
        self.assertTrue(paired_room_launch_ready(
            shift=shift, room_session=room_session, now=next_five,
        ))


    def test_coordinator_can_restore_a_future_skip_without_date_override_table(self):
        made = self.make()
        self.assertEqual(made.status_code, 201, made.data)
        day = self.local_day + timedelta(days=7)
        endpoint = self.url + made.data["id"] + "/skip/"
        with override_settings(KAKSHYA_WEEKLY_DAY_OVERRIDES_ENABLED=False), patch(
            "classroom_access.weekly_routines.WeeklyRoutineDayOverride.objects.filter",
            side_effect=AssertionError("Skip restore must not require migration 0008"),
        ):
            with patch("classroom_access.weekly_routines.timezone.now",
                       return_value=self.early):
                skipped = self.manager.post(endpoint, {
                    "local_date": day.isoformat(), "reason": "School holiday",
                }, format="json")
                restored = self.manager.delete(endpoint, {
                    "local_date": day.isoformat(),
                }, format="json")
            self.assertEqual(skipped.status_code, 201, skipped.data)
            self.assertEqual(restored.status_code, 200, restored.data)
            self.assertTrue(restored.data["restored"])
            self.assertFalse(WeeklyRoutineSkip.objects.exists())
            following = self.early + timedelta(days=7)
            with patch("classroom_access.weekly_routines.timezone.now",
                       return_value=following):
                self.assertEqual(ensure_weekly_day(
                    institution=self.org, now=following,
                ), 1)
            self.assertTrue(ClassShift.objects.filter(
                weekly_routine_id=made.data["id"], local_date=day,
                status=ClassShift.Status.PLANNED,
            ).exists())

    def test_restoring_a_prepared_skip_replans_it_using_current_weekly_hours(self):
        made = self.make()
        self.assertEqual(made.status_code, 201, made.data)
        day = self.local_day + timedelta(days=7)
        future_early = self.early + timedelta(days=7)
        endpoint = self.url + made.data["id"] + "/skip/"
        with patch("classroom_access.weekly_routines.timezone.now",
                   return_value=future_early):
            self.assertEqual(ensure_weekly_day(
                institution=self.org, now=future_early,
            ), 1)
        shift = ClassShift.objects.get(
            weekly_routine_id=made.data["id"], local_date=day,
        )
        previous_period = shift.periods.get()
        with patch("classroom_access.weekly_routines.timezone.now",
                   return_value=self.early):
            skipped = self.manager.post(endpoint, {
                "local_date": day.isoformat(), "reason": "School holiday",
            }, format="json")
        self.assertEqual(skipped.status_code, 201, skipped.data)
        shift.refresh_from_db()
        self.assertEqual(shift.status, ClassShift.Status.CANCELLED)
        # The routine may be edited before the coordinator restores its date.
        WeeklyRoutine.objects.filter(pk=made.data["id"]).update(
            label="Updated Sunday", start_time=time(8, 0), end_time=time(9, 0),
        )
        with patch("classroom_access.weekly_routines.timezone.now",
                   return_value=self.early):
            restored = self.manager.delete(endpoint, {
                "local_date": day.isoformat(),
            }, format="json")
        self.assertEqual(restored.status_code, 200, restored.data)
        shift.refresh_from_db()
        self.assertEqual(shift.status, ClassShift.Status.PLANNED)
        self.assertEqual(shift.label, "Updated Sunday")
        self.assertEqual(shift.opens_at, self.start + timedelta(days=7, hours=1))
        self.assertEqual(shift.periods.count(), 1)
        self.assertNotEqual(shift.periods.get().pk, previous_period.pk)
        self.assertEqual(shift.periods.get().scheduled_start_at, shift.opens_at)
        self.assertFalse(WeeklyRoutineSkip.objects.exists())

    def test_skip_restore_rejects_a_new_conflicting_class_without_losing_the_skip(self):
        made = self.make()
        self.assertEqual(made.status_code, 201, made.data)
        day = self.local_day + timedelta(days=7)
        endpoint = self.url + made.data["id"] + "/skip/"
        with patch("classroom_access.weekly_routines.timezone.now",
                   return_value=self.early):
            self.assertEqual(self.manager.post(endpoint, {
                "local_date": day.isoformat(), "reason": "Changed schedule",
            }, format="json").status_code, 201)
        ClassShift.objects.create(
            classroom=self.management, local_date=day, label="Replacement class",
            opens_at=self.start + timedelta(days=7),
            closes_at=self.start + timedelta(days=7, minutes=50),
        )
        with patch("classroom_access.weekly_routines.timezone.now",
                   return_value=self.early):
            response = self.manager.delete(endpoint, {
                "local_date": day.isoformat(),
            }, format="json")
        self.assertEqual(response.status_code, 400, response.data)
        self.assertTrue(WeeklyRoutineSkip.objects.filter(
            routine_id=made.data["id"], local_date=day,
        ).exists())

    def test_skipped_class_cannot_restore_after_start_or_by_teacher(self):
        made = self.make()
        self.assertEqual(made.status_code, 201, made.data)
        day = self.local_day + timedelta(days=7)
        endpoint = self.url + made.data["id"] + "/skip/"
        with patch("classroom_access.weekly_routines.timezone.now",
                   return_value=self.early):
            self.assertEqual(self.manager.post(endpoint, {
                "local_date": day.isoformat(),
            }, format="json").status_code, 201)
        teacher = APIClient()
        teacher.force_login(self.teacher)
        self.assertEqual(teacher.delete(endpoint, {
            "local_date": day.isoformat(),
        }, format="json").status_code, 403)
        with patch("classroom_access.weekly_routines.timezone.now",
                   return_value=self.start + timedelta(days=7)):
            response = self.manager.delete(endpoint, {
                "local_date": day.isoformat(),
            }, format="json")
        self.assertEqual(response.status_code, 400, response.data)
        self.assertTrue(WeeklyRoutineSkip.objects.filter(
            routine_id=made.data["id"], local_date=day,
        ).exists())

    def test_skip_restore_requires_existing_skip_and_valid_iso_date(self):
        made = self.make()
        self.assertEqual(made.status_code, 201, made.data)
        endpoint = self.url + made.data["id"] + "/skip/"
        with patch("classroom_access.weekly_routines.timezone.now",
                   return_value=self.early):
            missing = self.manager.delete(endpoint, {
                "local_date": (self.local_day + timedelta(days=7)).isoformat(),
            }, format="json")
            invalid = self.manager.delete(endpoint, {
                "local_date": "not a real day",
            }, format="json")
        self.assertEqual(missing.status_code, 400, missing.data)
        self.assertEqual(invalid.status_code, 400, invalid.data)


    def test_two_classes_allowed_in_both_rooms_materialize_in_distinct_scheduled_rooms(self):
        from .models import RoomDevice
        from .room_services import room_shifts_today

        first_room = RoomDevice.objects.get(pk=self.room["room"]["id"])
        first_room.classrooms.add(self.science)
        ClassMembership.objects.create(
            classroom=self.science, user=self.outsider, role="teacher",
        )
        other = self.manager.post(
            f"/api/institutions/{self.org.pk}/room-devices/",
            {"name": "Room 202", "class_ids": [str(self.management.pk), str(self.science.pk)]},
            format="json",
        )
        self.assertEqual(other.status_code, 201, other.data)
        self.pair(other.data["pairing_code"])
        first = self.make()
        second = self.make(
            class_id=str(self.science.pk), room_id=other.data["room"]["id"],
            teacher_id=str(self.outsider.pk), label="Science period", subject="Science",
        )
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(second.status_code, 201, second.data)
        self.assertEqual(ensure_weekly_day(institution=self.org, now=self.early), 2)
        self.assertEqual(ensure_weekly_day(institution=self.org, now=self.early), 0)

        for routine, room_id, classroom in (
            (first, self.room["room"]["id"], self.management),
            (second, other.data["room"]["id"], self.science),
        ):
            shift = ClassShift.objects.get(weekly_routine_id=routine.data["id"])
            session = RoomDeviceSession.objects.get(room_id=room_id, revoked_at__isnull=True)
            # Both rooms allow both classes, so both cancelled legacy fixtures
            # are visible, but ONLY the room's own scheduled weekly occurrence.
            self.assertCountEqual(
                [(row["id"], row["status"]) for row in room_shifts_today(
                    session=session, now=self.early)],
                [(str(self.shift.pk), ClassShift.Status.CANCELLED),
                 (str(self.science_shift.pk), ClassShift.Status.CANCELLED),
                 (str(shift.pk), ClassShift.Status.PLANNED)],
            )
            # Both classes are allowed in both rooms, but their respective
            # scheduled rooms must not block one another's auto-prepare.
            self.assertTrue(paired_room_launch_ready(
                shift=shift, room_session=session, now=self.five_minutes,
            ))
            with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
                listing = self.manager.get(
                    f"/api/institutions/{self.org.pk}/classes/{classroom.pk}/class-shifts/",
                )
            self.assertEqual(listing.status_code, 200, listing.data)
            item = next(row for row in listing.data["shifts"] if row["id"] == str(shift.pk))
            self.assertEqual(item["scheduled_room_id"], room_id)

        # Keep the date-only room collision check on the same exact scope.
        from .weekly_routines import _other_room_conflicts
        rule = WeeklyRoutine.objects.get(pk=first.data["id"])
        shift = ClassShift.objects.get(weekly_routine=rule)
        _other_room_conflicts(rule, self.local_day, shift.opens_at, shift.closes_at,
                              exclude_shift_id=shift.pk)

    def test_room_occupancy_preserves_conservative_one_off_scope(self):
        from .models import RoomDevice
        from .weekly_routines import _room_occupying_shifts

        room = RoomDevice.objects.get(pk=self.room["room"]["id"])
        room.classrooms.add(self.science)
        # A one-off does not persist a selected room. Its potential occupancy
        # cannot safely be narrowed just because weekly rules now can.
        self.assertTrue(_room_occupying_shifts(room).filter(pk=self.science_shift.pk).exists())
        self.assertTrue(_room_occupying_shifts(room).filter(pk=self.shift.pk).exists())



    def test_period_end_while_waiting_for_authority_lock_denies_pin(self):
        from django.core.exceptions import PermissionDenied
        from operations.models import Institution
        from teaching.models import TeachingSession
        from .models import ShiftTeacherPinUse, ShiftTeachingState
        from .services import issue_teacher_daily_pin
        from .teaching_services import claim_shift_teacher

        ClassMembership.objects.create(
            classroom=self.management, user=self.outsider, role="teacher",
        )
        made = self.make(teacher_id=None, label="Two periods", periods=[
            {"teacher_id": str(self.teacher.pk), "subject": "Maths",
             "weekdays": [6], "start_time": "07:00", "end_time": "07:25"},
            {"teacher_id": str(self.outsider.pk), "subject": "Science",
             "weekdays": [6], "start_time": "07:25", "end_time": "07:50"},
        ])
        self.assertEqual(made.status_code, 201, made.data)
        ensure_weekly_day(institution=self.org, now=self.early)
        shift = ClassShift.objects.get(weekly_routine_id=made.data["id"])
        shift.status = ClassShift.Status.ACTIVE
        shift.save(update_fields=["status"])
        session = RoomDeviceSession.objects.get(room_id=self.room["room"]["id"])
        state = ShiftTeachingState.objects.create(shift=shift, room_session=session)
        code = issue_teacher_daily_pin(
            coordinator=self.teacher, institution=self.org, teacher=self.teacher,
            on_date=self.local_day, self_service=True,
        )["pin"]
        boundary = self.start + timedelta(minutes=25)
        clock = [boundary - timedelta(seconds=1)]
        original = Institution.objects.select_for_update

        def at_lock(*args, **kwargs):
            clock[0] = boundary
            return original(*args, **kwargs)

        with patch("classroom_access.teaching_services.timezone.now", side_effect=lambda: clock[0]):
            with patch.object(Institution.objects, "select_for_update", side_effect=at_lock):
                with self.assertRaisesMessage(PermissionDenied, "not scheduled for the current period"):
                    claim_shift_teacher(
                        shift=shift, teacher_id=str(self.teacher.pk), pin=code,
                        room_session=session,
                    )
        state.refresh_from_db()
        self.assertIsNone(state.current_teacher_id)
        self.assertFalse(ShiftTeacherPinUse.objects.filter(shift=shift).exists())
        self.assertFalse(TeachingSession.objects.filter(classroom=self.management).exists())
        self.assertFalse(TeachingPeriod.objects.filter(shift=shift).exclude(
            status=TeachingPeriod.Status.SCHEDULED, teaching_session__isnull=True,
        ).exists())


    def test_personal_agenda_projects_only_own_periods_then_prefers_dated_rows(self):
        ClassMembership.objects.create(
            classroom=self.management, user=self.outsider, role="teacher",
        )
        made = self.make(teacher_id=None, label="Personal agenda", periods=[
            {"teacher_id": str(self.teacher.pk), "subject": "My maths",
             "weekdays": [6], "start_time": "07:00", "end_time": "07:25"},
            {"teacher_id": str(self.outsider.pk), "subject": "Other science",
             "weekdays": [6], "start_time": "07:25", "end_time": "07:50"},
        ])
        self.assertEqual(made.status_code, 201, made.data)
        path = f"/api/institutions/{self.org.pk}/teacher-workspace/"
        with patch("classroom_access.teaching_services.timezone.now", return_value=self.early):
            response = self.phone.get(path)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["teacher_id"], str(self.teacher.pk))
        self.assertEqual(len(response.data["agenda"]), 1)
        item = response.data["agenda"][0]
        self.assertEqual(item["subject"], "My maths")
        self.assertEqual(item["source"], "projected")
        self.assertEqual(item["room_id"], self.room["room"]["id"])
        self.assertIsNone(item["shift_id"])
        self.assertEqual(item["scheduled_start_at"], self.start)
        self.assertFalse(ClassShift.objects.filter(weekly_routine_id=made.data["id"]).exists())
        self.assertFalse(TeachingPeriod.objects.filter(shift__weekly_routine_id=made.data["id"]).exists())
        ensure_weekly_day(institution=self.org, now=self.early)
        shift = ClassShift.objects.get(weekly_routine_id=made.data["id"])
        with patch("classroom_access.teaching_services.timezone.now", return_value=self.early):
            recorded = self.phone.get(path)
        self.assertEqual(recorded.status_code, 200, recorded.data)
        self.assertEqual(len(recorded.data["agenda"]), 1)
        self.assertEqual(recorded.data["agenda"][0]["source"], "recorded")
        self.assertEqual(recorded.data["agenda"][0]["shift_id"], str(shift.pk))
        self.assertEqual(recorded.data["agenda"][0]["subject"], "My maths")
        shift.status = ClassShift.Status.CANCELLED
        shift.save(update_fields=["status"])
        with patch("classroom_access.teaching_services.timezone.now", return_value=self.early):
            cancelled = self.phone.get(path)
        self.assertEqual(len(cancelled.data["agenda"]), 1)
        self.assertEqual(cancelled.data["agenda"][0]["status"], "cancelled")

    def test_personal_agenda_respects_skip_and_date_substitution_without_writes(self):
        ClassMembership.objects.create(
            classroom=self.management, user=self.outsider, role="teacher",
        )
        made = self.make()
        self.assertEqual(made.status_code, 201, made.data)
        next_day = self.local_day + timedelta(days=7)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            saved = self.manager.post(self.url + made.data["id"] + "/date-change/", {
                "local_date": next_day.isoformat(), "label": "Substitute Sunday",
                "start_time": "08:00", "end_time": "09:00",
                "periods": [{"teacher_id": str(self.outsider.pk), "subject": "Substitute science",
                             "start_time": "08:10", "end_time": "08:50"}],
            }, format="json")
        self.assertEqual(saved.status_code, 200, saved.data)
        path = f"/api/institutions/{self.org.pk}/teacher-workspace/"
        substitute = APIClient()
        substitute.force_login(self.outsider)
        with patch("classroom_access.teaching_services.timezone.now", return_value=self.early + timedelta(days=7)):
            self.assertEqual(self.phone.get(path).data["agenda"], [])
            response = substitute.get(path)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual([item["subject"] for item in response.data["agenda"]], ["Substitute science"])
        self.assertEqual(response.data["agenda"][0]["source"], "projected")
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            skipped = self.manager.post(self.url + made.data["id"] + "/skip/", {
                "local_date": self.local_day.isoformat(), "reason": "Holiday",
            }, format="json")
        self.assertEqual(skipped.status_code, 201, skipped.data)
        with patch("classroom_access.teaching_services.timezone.now", return_value=self.early):
            self.assertEqual(self.phone.get(path).data["agenda"], [])
        self.assertFalse(ClassShift.objects.filter(weekly_routine_id=made.data["id"]).exists())


    def test_future_edit_preserves_current_rule_and_materialized_periods(self):
        made = self.make()
        self.assertEqual(made.status_code, 201, made.data)
        self.assertEqual(ensure_weekly_day(institution=self.org, now=self.early), 1)
        original = WeeklyRoutine.objects.get(pk=made.data["id"])
        shift = ClassShift.objects.get(weekly_routine=original)
        period = TeachingPeriod.objects.get(shift=shift)
        tomorrow = self.local_day + timedelta(days=1)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            changed = self.manager.patch(self.url + made.data["id"] + "/", {
                **self.payload, "revision": 0, "effective_from": tomorrow.isoformat(),
                "label": "Future lessons", "subject": "Future science", "auto_prepare": False,
            }, format="json")
        self.assertEqual(changed.status_code, 200, changed.data)
        self.assertNotEqual(changed.data["id"], made.data["id"])
        self.assertEqual(changed.data["supersedes_id"], made.data["id"])
        self.assertEqual(changed.data["previous_revision"], 1)
        self.assertEqual(changed.data["previous_effective_until"], self.local_day.isoformat())
        original.refresh_from_db()
        period.refresh_from_db()
        shift.refresh_from_db()
        self.assertEqual(original.effective_until, self.local_day)
        self.assertEqual(original.room_id, shift.weekly_routine.room_id)
        self.assertEqual(original.subject, "Mathematics")
        self.assertTrue(original.auto_prepare)
        self.assertEqual(period.subject, "Mathematics")
        self.assertEqual(shift.weekly_routine_id, original.pk)
        self.assertEqual(ensure_weekly_day(institution=self.org, now=self.early), 0)
        self.assertEqual(ensure_weekly_day(institution=self.org, now=self.early + timedelta(days=7)), 1)
        successor = ClassShift.objects.get(weekly_routine_id=changed.data["id"])
        self.assertEqual(successor.periods.get().subject, "Future science")
        self.assertFalse(ClassShift.objects.filter(weekly_routine=original, local_date__gt=self.local_day).exists())
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            stale = self.manager.patch(self.url + made.data["id"] + "/", {
                **self.payload, "revision": 0, "effective_from": tomorrow.isoformat(),
            }, format="json")
        self.assertEqual(stale.status_code, 400, stale.data)

    def test_future_edit_does_not_drop_date_exceptions(self):
        made = self.make()
        self.assertEqual(made.status_code, 201, made.data)
        future = self.local_day + timedelta(days=7)
        with patch("classroom_access.weekly_routines.timezone.now", return_value=self.early):
            skipped = self.manager.post(self.url + made.data["id"] + "/skip/", {
                "local_date": future.isoformat(), "reason": "Holiday",
            }, format="json")
            self.assertEqual(skipped.status_code, 201, skipped.data)
            blocked = self.manager.patch(self.url + made.data["id"] + "/", {
                **self.payload, "revision": 0,
                "effective_from": (self.local_day + timedelta(days=1)).isoformat(),
            }, format="json")
        self.assertEqual(blocked.status_code, 400, blocked.data)
        self.assertEqual(WeeklyRoutine.objects.count(), 1)
        self.assertTrue(WeeklyRoutineSkip.objects.filter(routine_id=made.data["id"], local_date=future).exists())
        original = WeeklyRoutine.objects.get(pk=made.data["id"])
        self.assertIsNone(original.effective_until)
        self.assertEqual(original.revision, 0)
