"""Run only through Django's disposable PostgreSQL test database."""
from concurrent.futures import ThreadPoolExecutor
from queue import Queue
from unittest.mock import patch

from django.core.exceptions import PermissionDenied
from django.db import connection, connections, transaction
from django.test import TransactionTestCase, override_settings
from rest_framework.test import APIClient

from classrooms.models import ClassMembership
from operations.models import Institution
from teaching.models import TeachingSession
from . import test_board_memory, test_pin_postgres_concurrency
from .board_memory import BoardRevisionConflict, checkpoint_board_memory
from .models import RoomDevice, ShiftTeachingState


def _pid():
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_backend_pid()")
        return cursor.fetchone()[0]


def _save(request, ready):
    try:
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute("SET LOCAL lock_timeout = '8s'")
            ready.put(_pid())
            return checkpoint_board_memory(**request)
    finally:
        connections.close_all()


@override_settings(
    KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
    KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}},
)
class BoardCheckpointConcurrencyTests(TransactionTestCase):
    _await_real_row_block = (
        test_pin_postgres_concurrency.PostgresPinConcurrencyTests._await_real_row_block
    )

    def setUp(self):
        self.assertEqual(connection.vendor, "postgresql")
        self.fixture = test_board_memory.BoardMemoryTests()
        self.fixture.setUp()
        self.first = self._activate()

    def _freeze_time(self):
        clock = patch("classroom_access.board_materials.timezone.now", return_value=self.fixture.now)
        clock.start()
        self.addCleanup(clock.stop)

    def _activate(self):
        fixture = self.fixture
        fixture.activate()
        state = ShiftTeachingState.objects.get(shift=fixture.shift)
        return dict(
            shift_id=fixture.shift.pk, board={"room_session": state.room_session},
            expected_session_id=fixture.lesson_id, expected_revision=0,
            payload=fixture.snapshot(fixture.ink()),
        )

    def test_second_classroom_commits_while_first_save_is_uncommitted(self):
        fixture = self.fixture
        # Pair a distinct board and teacher in the same institution.
        RoomDevice.objects.filter(pk=self.first["board"]["room_session"].room_id).update(name="Room A")
        fixture.board = APIClient()
        fixture.teacher = fixture.outsider
        fixture.phone.force_login(fixture.teacher)
        fixture.shift = fixture.science_shift
        ClassMembership.objects.create(classroom=fixture.science, user=fixture.teacher, role="teacher")
        second = self._activate()
        self._freeze_time()
        ready = Queue()
        with ThreadPoolExecutor(max_workers=1) as pool:
            with transaction.atomic():
                checkpoint_board_memory(**self.first)
                saved = pool.submit(_save, second, ready)
                self.assertNotEqual(ready.get(timeout=5), _pid())
                self.assertEqual(saved.result(timeout=10)["revision"], 1)
        for request in (self.first, second):
            lesson = TeachingSession.objects.get(pk=request["expected_session_id"])
            self.assertEqual(lesson.revision, 1)

    def _blocked_save(self, hold):
        self._freeze_time()
        ready = Queue()
        with ThreadPoolExecutor(max_workers=1) as pool:
            with transaction.atomic():
                hold()
                saved = pool.submit(_save, self.first, ready)
                self.assertTrue(self._await_real_row_block(ready.get(timeout=5), _pid()))
            return saved.result(timeout=10)

    def test_waiting_save_observes_school_deactivation(self):
        with self.assertRaises(PermissionDenied):
            self._blocked_save(lambda: Institution.objects.filter(pk=self.fixture.org.pk).update(active=False))
        lesson = TeachingSession.objects.get(pk=self.first["expected_session_id"])
        self.assertEqual(lesson.revision, 0)
        self.assertNotIn("board_checkpoint", lesson.current_stage)

    def test_same_lesson_still_serializes_and_rejects_stale_ink(self):
        def save_different_ink():
            checkpoint_board_memory(**{**self.first, "payload": self.fixture.snapshot()})

        with self.assertRaises(BoardRevisionConflict):
            self._blocked_save(save_different_ink)
        lesson = TeachingSession.objects.get(pk=self.first["expected_session_id"])
        self.assertEqual(lesson.revision, 1)
