"""Register a trusted PDF export of a PPTX asset; never run Office in Django."""
import hashlib
from pathlib import Path

from django.core.files import File
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from classrooms.derivative_import import (
    MAX_EXPORT_BYTES, derivative_import_action, stage_pdf_export, validate_export_geometry,
)
from classrooms.models import ResourceAsset
from classrooms.previews import pdf_manifest, pptx_manifest


class Command(BaseCommand):
    help = "Attach a trusted, externally rendered PPTX PDF to a private asset."

    def add_arguments(self, parser):
        parser.add_argument("--asset-id", required=True)
        parser.add_argument("--pdf", required=True)

    def handle(self, *args, **options):
        try:
            asset = ResourceAsset.objects.get(pk=options["asset_id"])
        except (ResourceAsset.DoesNotExist, ValueError):
            raise CommandError("Unknown PPTX asset ID.") from None
        if asset.kind != ResourceAsset.Kind.PPTX or not asset.file:
            raise CommandError("Only existing uploaded PPTX assets can be converted.")

        pdf_path = Path(options["pdf"])
        try:
            if not pdf_path.is_file() or not 0 < pdf_path.stat().st_size <= MAX_EXPORT_BYTES:
                raise CommandError("PDF export missing, empty or larger than 60 MiB.")
            with pdf_path.open("rb") as exported, stage_pdf_export(exported) as staged:
                try:
                    converted = pdf_manifest(staged)
                except Exception:
                    raise CommandError("Cannot read the rendered PDF.") from None

                digest = hashlib.sha256()
                with asset.file.open("rb") as original:
                    for chunk in iter(lambda: original.read(1024 * 1024), b""):
                        digest.update(chunk)
                    original.seek(0)
                    source = pptx_manifest(original, str(asset.pk))
                validate_export_geometry(source, converted)
                verified_digest = digest.hexdigest()

                with transaction.atomic():
                    locked = ResourceAsset.objects.select_for_update().get(pk=asset.pk)
                    if (locked.kind != ResourceAsset.Kind.PPTX
                            or locked.file.name != asset.file.name
                            or locked.uploaded_by_id != asset.uploaded_by_id):
                        raise CommandError("The source PPTX changed during verification.")
                    action = derivative_import_action(
                        locked.rendered_pdf.name, locked.rendered_pdf_source_sha256,
                        verified_digest, locked.rendered_pdf.storage.exists,
                    )
                    if action == "reuse":
                        self.stdout.write("Already imported for this source; existing reference retained.")
                        return
                    if action != "publish":
                        raise CommandError(
                            "Existing derivative registration needs reviewed repair; nothing replaced."
                        )
                    # Publish exactly the bytes inspected above, not a reopened
                    # export path. A storage write cannot roll back with SQL;
                    # failures may leave an orphan for read-only reconciliation.
                    staged.seek(0)
                    locked.rendered_pdf.save(
                        str(asset.pk) + "/" + verified_digest + ".pdf",
                        File(staged), save=False,
                    )
                    locked.rendered_pdf_source_sha256 = verified_digest
                    locked.save(update_fields=["rendered_pdf", "rendered_pdf_source_sha256"])
        except CommandError:
            raise
        except Exception:
            raise CommandError(
                "PDF import could not be completed; inspect storage and registration before retrying."
            ) from None
        self.stdout.write(self.style.SUCCESS("Verified PDF preview imported."))
