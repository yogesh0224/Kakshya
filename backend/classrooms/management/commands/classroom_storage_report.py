"""Read-only, bounded estimate of classroom data and original upload usage.

No individual names, filenames, snapshot contents, media URLs or secrets are
printed. This is a diagnostic, not a billing figure or database storage metric.
"""
import json

from django.core.management.base import BaseCommand, CommandError
from django.db import connection
from django.db.models import BigIntegerField, Count, F, Func, Sum

from classrooms.models import Classroom, ResourceAsset
from teaching.models import AnnotationDocument, ClassMemory, TeachingMoment, TeachingSession


# Each projection returns only a scalar length, never a JSON document.
# pg_column_size measures the stored datum (possibly compressed), not a
# complete table, index, TOAST allocation, backup or provider bill.
def postgres_json_sample(model, field, ordering, limit):
    lengths = model.objects.order_by(*ordering).annotate(
        keop_bytes=Func(F(field), function="pg_column_size", output_field=BigIntegerField()),
    ).values_list("keop_bytes", flat=True)[:limit]
    inspected = total = 0
    for size in lengths.iterator(chunk_size=100):
        inspected += 1
        total += int(size or 0)
    return inspected, total


class Command(BaseCommand):
    help = "Read-only aggregate classroom storage report (never deletes or migrates data)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--max-memories", type=int, default=5_000,
            help="Maximum most-recent Class Memory snapshots to inspect (1-100000; default 5000).",
        )
        parser.add_argument(
            "--postgres-json-sizes", action="store_true",
            help="Measure PostgreSQL stored JSON datum sizes for bounded samples of memory, stages, annotations and moments; no JSON returned to Python.",
        )

    def handle(self, *args, **options):
        limit = options["max_memories"]
        if not 1 <= limit <= 100_000:
            raise CommandError("--max-memories must be between 1 and 100000.")

        native_sizes = options["postgres_json_sizes"]
        if native_sizes and connection.vendor != "postgresql":
            raise CommandError("--postgres-json-sizes requires PostgreSQL; omit it for the portable JSON estimate.")

        assets = ResourceAsset.objects.aggregate(
            count=Count("pk"), original_bytes=Sum("size_bytes"),
        )
        derivatives = ResourceAsset.objects.exclude(
            rendered_pdf="",
        ).filter(rendered_pdf__isnull=False).count()
        memory_total = ClassMemory.objects.count()
        if native_sizes:
            measured, estimated_bytes = postgres_json_sample(
                ClassMemory, "snapshot", ("-created_at", "-pk"), limit,
            )
        else:
            measured = 0
            estimated_bytes = 0
            # Preserve the portable compact JSON estimate and its historical
            # meaning. This is not comparable to stored PostgreSQL bytes.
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
        if native_sizes:
            self.stdout.write(f"Inspected snapshot PostgreSQL datum bytes: {estimated_bytes}")
        else:
            self.stdout.write(f"Approximate inspected snapshot JSON bytes: {estimated_bytes}")
        if measured < memory_total:
            self.stdout.write(
                "Partial sample only: increase --max-memories to inspect more records."
            )
        if native_sizes:
            # Same row cap per field; each ordering is deterministic. Null
            # snapshots count as sampled rows but contribute zero bytes.
            for label, model, field, ordering in (
                ("Teaching session current stages (active and ended)", TeachingSession,
                 "current_stage", ("-started_at", "-pk")),
                ("Annotation strokes", AnnotationDocument, "strokes", ("-updated_at", "-pk")),
                ("Teaching moment ink", TeachingMoment, "strokes_snapshot", ("-created_at", "-pk")),
                ("Teaching moment viewport history", TeachingMoment, "viewport_snapshots", ("-created_at", "-pk")),
            ):
                count, size = postgres_json_sample(model, field, ordering, limit)
                self.stdout.write(f"{label}: {count} rows inspected; {size} PostgreSQL datum bytes")
            self.stdout.write(
                "Native samples are capped independently per field by --max-memories. "
                "Do not extrapolate them to total database use. pg_column_size includes "
                "datum representation/compression, not complete heap/TOAST/index allocation. "
                "Excludes converted PDF bytes, unreferenced objects, backups and bandwidth. "
                "Not comparable to compact JSON estimates."
            )
        else:
            self.stdout.write(
                "Excludes actual PostgreSQL index/JSONB overhead, converted PDF bytes, "
                "live teaching stage/annotation/moment JSON bytes, unreferenced storage objects, "
                "backups, and bandwidth."
            )
