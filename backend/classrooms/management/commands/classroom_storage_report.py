"""Read-only, bounded estimate of classroom data and original upload usage.

No individual names, filenames, snapshot contents, media URLs or secrets are
printed. This is a diagnostic, not a billing figure or database storage metric.
"""
import json

from django.core.management.base import BaseCommand, CommandError
from django.db.models import Count, Sum

from classrooms.models import Classroom, ResourceAsset
from teaching.models import AnnotationDocument, ClassMemory, TeachingMoment, TeachingSession


class Command(BaseCommand):
    help = "Read-only aggregate classroom storage report (never deletes or migrates data)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--max-memories", type=int, default=5_000,
            help="Maximum most-recent Class Memory snapshots to inspect (1-100000; default 5000).",
        )

    def handle(self, *args, **options):
        limit = options["max_memories"]
        if not 1 <= limit <= 100_000:
            raise CommandError("--max-memories must be between 1 and 100000.")

        assets = ResourceAsset.objects.aggregate(
            count=Count("pk"), original_bytes=Sum("size_bytes"),
        )
        derivatives = ResourceAsset.objects.exclude(
            rendered_pdf="",
        ).filter(rendered_pdf__isnull=False).count()
        memory_total = ClassMemory.objects.count()
        measured = 0
        estimated_bytes = 0
        # Stream only a bounded slice of JSON. Iteration does NOT dump the
        # full table into Python or perform per-object S3/storage HEAD calls.
        rows = ClassMemory.objects.order_by("-created_at", "-pk").values_list(
            "snapshot", flat=True,
        )[:limit]
        for snapshot in rows.iterator(chunk_size=100):
            estimated_bytes += len(json.dumps(
                snapshot, ensure_ascii=False, separators=(",", ":"),
            ).encode("utf-8"))
            measured += 1

        self.stdout.write("Kakshya classroom storage — read-only aggregate")
        self.stdout.write(f"Classes: {Classroom.objects.count()}")
        self.stdout.write(f"Active teaching sessions: {TeachingSession.objects.filter(status=TeachingSession.Status.ACTIVE).count()}")
        self.stdout.write(f"Original Library assets: {assets['count']}")
        self.stdout.write(f"Original upload bytes (DB metadata): {int(assets['original_bytes'] or 0)}")
        self.stdout.write(f"Rendered-PDF object references: {derivatives}")
        self.stdout.write(f"Native teaching moments: {TeachingMoment.objects.count()}")
        self.stdout.write(f"Annotation documents: {AnnotationDocument.objects.count()}")
        self.stdout.write(f"Class Memory records: {memory_total}")
        self.stdout.write(f"Class Memory snapshots inspected: {measured}")
        self.stdout.write(f"Approximate inspected snapshot JSON bytes: {estimated_bytes}")
        if measured < memory_total:
            self.stdout.write(
                "Partial sample only: increase --max-memories to inspect more records."
            )
        self.stdout.write(
            "Excludes actual PostgreSQL index/JSONB overhead, converted PDF bytes, "
            "live teaching stage/annotation/moment JSON bytes, unreferenced storage objects, "
            "backups, and bandwidth."
        )
