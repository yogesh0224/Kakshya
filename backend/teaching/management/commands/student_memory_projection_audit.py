"""Read-only parity audit of PostgreSQL student history metadata."""
import json

from django.core.management.base import BaseCommand, CommandError
from django.db import connection

from teaching.models import ClassMemory
from teaching.student_index_projection import StudentIndexSnapshot, compact_student_snapshot


def json_bytes(value):
    return len(json.dumps(value, ensure_ascii=False, separators=(",", ":"),
                          allow_nan=False).encode("utf-8"))


class Command(BaseCommand):
    help = "Compare bounded SQL/Python student index projections (read only, no identifiers or content)."

    def add_arguments(self, parser):
        parser.add_argument("--max-memories", type=int, default=100)

    def handle(self, *args, **options):
        limit = options["max_memories"]
        if not 1 <= limit <= 500:
            raise CommandError("--max-memories must be between 1 and 500.")
        if connection.vendor != "postgresql":
            raise CommandError("Student index SQL parity audit requires PostgreSQL.")
        rows = ClassMemory.objects.order_by("-created_at", "-id").annotate(
            index_snapshot=StudentIndexSnapshot(),
        ).values_list("snapshot", "index_snapshot")[:limit]
        inspected = mismatches = original_bytes = projected_bytes = 0
        # Deliberately retrieve both shapes ONLY in this diagnostic.
        # Small chunks and capped count; no writes and no private output.
        for original, projected in rows.iterator(chunk_size=5):
            inspected += 1
            mismatches += int(compact_student_snapshot(original) != projected)
            original_bytes += json_bytes(original)
            projected_bytes += json_bytes(projected)
        self.stdout.write("Student Class Memory SQL projection parity — READ ONLY")
        self.stdout.write(f"Snapshots inspected: {inspected}")
        self.stdout.write(f"Projection mismatches: {mismatches}")
        self.stdout.write(f"Original compact JSON bytes: {original_bytes}")
        self.stdout.write(f"Projected compact JSON bytes: {projected_bytes}")
        self.stdout.write("Byte estimates exclude SQL protocol, compression and database I/O; no contents or identifiers printed.")
        if mismatches:
            raise CommandError("Projection mismatch; do not integrate this research query.")
        if not inspected:
            self.stdout.write("No records inspected; no parity evidence.")
