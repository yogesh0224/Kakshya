"""Read-only structural teaching and board recovery reference audit."""
from collections import Counter
import json
from uuid import UUID

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.db.models import F

from classroom_access.board_memory_recovery import verified_turn
from classroom_access.models import ShiftTeachingState, TeachingPeriod
from teaching.models import AnnotationDocument, ClassMemory, TeachingMoment, TeachingSession


def classify_binding(session, turn, state):
    """Structural binding only; never an eligibility or authorization decision."""
    if turn is None:
        return "invalid_turn"
    if state is None:
        return "missing_shift_state"
    if (turn["shift_id"] != str(state.shift_id)
            or session.classroom_id != state.shift.classroom_id
            or turn.get("room_session_id") != (str(state.room_session_id) if state.room_session_id else None)
            or turn.get("lobby_session_id") != (str(state.lobby_session_id) if state.lobby_session_id else None)):
        return "binding_mismatch"
    if state.current_teacher_id is None:
        return "released_claim" if state.started_at is None else "binding_mismatch"
    if (state.current_teacher_id != session.started_by_id or state.started_at is None
            or state.started_at.isoformat() != turn.get("started_at")):
        return "binding_mismatch"
    return "matching_claim"


def relational_counts():
    # Only compare immutable relational identities, not current visibility or
    # membership (which can legitimately change after a lesson is committed).
    return {
        "memory_classroom_mismatch": ClassMemory.objects.exclude(
            classroom_id=F("session__classroom_id")).count(),
        "memory_session_not_ended": ClassMemory.objects.exclude(
            session__status=TeachingSession.Status.ENDED).count(),
        "period_session_classroom_mismatch": TeachingPeriod.objects.filter(
            teaching_session__isnull=False).exclude(
                shift__classroom_id=F("teaching_session__classroom_id")).count(),
        "period_session_teacher_mismatch": TeachingPeriod.objects.filter(
            teaching_session__isnull=False).exclude(
                teacher_id=F("teaching_session__started_by_id")).count(),
        "moment_whiteboard_session_mismatch": TeachingMoment.objects.filter(
            whiteboard__isnull=False).exclude(
                session_id=F("whiteboard__session_id")).count(),
        "annotation_whiteboard_session_mismatch": AnnotationDocument.objects.filter(
            whiteboard__isnull=False).exclude(
                session_id=F("whiteboard__session_id")).count(),
        "moment_resource_classroom_mismatch": TeachingMoment.objects.filter(
            resource__isnull=False).exclude(
                session__classroom_id=F("resource__classroom_id")).count(),
        "annotation_resource_classroom_mismatch": AnnotationDocument.objects.filter(
            resource__isnull=False).exclude(
                session__classroom_id=F("resource__classroom_id")).count(),
    }


def active_turn_counts(limit):
    sessions = list(TeachingSession.objects.filter(
        status=TeachingSession.Status.ACTIVE,
        current_stage__has_key="board_turn",
    ).select_related("classroom").only(
        "id", "classroom_id", "classroom__organization_id", "started_by_id",
        "revision", "current_stage",
    ).order_by("pk")[:limit + 1])
    truncated = len(sessions) > limit
    sessions = sessions[:limit]
    turns = [(session, verified_turn(session)) for session in sessions]
    # verified_turn checks shift UUID validity; normalize lookup keys while
    # retaining the original string for the exact recovery binding check.
    shift_ids = {UUID(turn["shift_id"]) for _, turn in turns if turn is not None}
    states = {state.shift_id: state for state in ShiftTeachingState.objects.filter(
        shift_id__in=shift_ids,
    ).select_related("shift").only(
        "shift_id", "shift__classroom_id", "room_session_id", "lobby_session_id",
        "current_teacher_id", "started_at",
    )}
    counts = Counter({name: 0 for name in (
        "invalid_turn", "missing_shift_state", "binding_mismatch",
        "released_claim", "matching_claim",
    )})
    acknowledged = 0
    for session, turn in turns:
        state = states.get(UUID(turn["shift_id"])) if turn is not None else None
        counts[classify_binding(session, turn, state)] += 1
        acknowledged += int(session.revision > 0)
    return {
        "inspected": len(sessions), "truncated": truncated,
        "with_acknowledged_revision": acknowledged,
        "without_acknowledged_revision": len(sessions) - acknowledged,
        "binding_counts": dict(counts),
    }


def inspect_teaching_integrity(limit):
    if connection.vendor != "postgresql":
        raise CommandError("This audit requires the existing PostgreSQL database.")
    if connection.in_atomic_block or not connection.get_autocommit():
        raise CommandError("Run outside an existing transaction.")
    with transaction.atomic():
        with connection.cursor() as cursor:
            cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            cursor.execute("SET LOCAL statement_timeout = '5s'")
            cursor.execute("SET LOCAL lock_timeout = '1s'")
        relations = relational_counts()
        turns = active_turn_counts(limit)
    findings = sum(relations.values()) + sum(
        turns["binding_counts"][key] for key in
        ("invalid_turn", "missing_shift_state", "binding_mismatch")
    )
    return {
        "relation_findings": relations,
        "active_board_turn_sample": turns,
        "structural_status": (
            "REVIEW" if findings else "INCOMPLETE" if turns["truncated"] else "NO_FINDINGS"
        ),
        "release_status": "HOLD",
    }


class Command(BaseCommand):
    help = "Audit teaching references and bounded active board bindings; no repairs."
    requires_system_checks = []
    requires_migrations_checks = False

    def add_arguments(self, parser):
        parser.add_argument("--confirmed-local-postgres", action="store_true")
        parser.add_argument("--max-active-turns", type=int, default=100)

    def handle(self, *args, **options):
        if not options["confirmed_local_postgres"]:
            raise CommandError("Privately verify the intended local PostgreSQL configuration first.")
        limit = options["max_active_turns"]
        if not 1 <= limit <= 500:
            raise CommandError("--max-active-turns must be between 1 and 500.")
        try:
            report = inspect_teaching_integrity(limit)
        except CommandError:
            raise
        except Exception as exc:
            raise CommandError("Read-only teaching audit failed: " + type(exc).__name__) from None
        self.stdout.write(json.dumps(report, indent=2))
        if report["structural_status"] != "NO_FINDINGS":
            raise CommandError("Review teaching integrity findings or incomplete sample; no changes made.")
