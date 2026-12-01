"""Register a trusted PDF export of a PPTX asset; never run Office in Django."""
from pathlib import Path
from uuid import uuid4

from django.core.files import File
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from classrooms.derivative_import import (
    MAX_EXPORT_BYTES, bounded_identity, derivative_import_action, stage_import_bytes,
    stage_pdf_export, stored_identity_matches, validate_export_geometry,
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

                staged.seek(0)
                export_identity = bounded_identity(staged)
                with asset.file.storage.open(asset.file.name, "rb") as original, \
                        stage_import_bytes(original) as source_copy:
                    source_identity = bounded_identity(source_copy)
                    if source_identity[0] != asset.size_bytes:
                        raise CommandError("The source PPTX size does not match its registration.")
                    source_copy.seek(0)
                    source = pptx_manifest(source_copy, str(asset.pk))
                validate_export_geometry(source, converted)
                verified_digest = source_identity[1]

                with transaction.atomic():
                    locked = ResourceAsset.objects.select_for_update().get(pk=asset.pk)
                    if (locked.kind != ResourceAsset.Kind.PPTX
                            or locked.file.name != asset.file.name
                            or locked.uploaded_by_id != asset.uploaded_by_id
                            or locked.size_bytes != source_identity[0]):
                        raise CommandError("The source PPTX changed during verification.")
                    # Re-read under the asset lock. Supported application
                    # writes never replace original bytes in place; external
                    # storage edits remain outside the SQL lock's authority.
                    if not stored_identity_matches(locked.file.storage, locked.file.name, source_identity):
                        raise CommandError("The source PPTX bytes changed during verification.")
                    action = derivative_import_action(
                        locked.rendered_pdf.name, locked.rendered_pdf_source_sha256,
                        verified_digest, locked.rendered_pdf.storage.exists,
                    )
                    if action == "reuse":
                        if not stored_identity_matches(locked.rendered_pdf.storage,
                                                       locked.rendered_pdf.name, export_identity):
                            raise CommandError("Existing derivative bytes differ; reviewed repair required.")
                        self.stdout.write("Already imported for this source; identical stored bytes verified.")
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
                        str(asset.pk) + "/" + verified_digest + "-" + uuid4().hex + ".pdf",
                        File(staged), save=False,
                    )
                    # Read the returned storage key, not the requested name or
                    # the staged file. Never register an unverified object.
                    if not stored_identity_matches(locked.rendered_pdf.storage,
                                                   locked.rendered_pdf.name, export_identity):
                        raise CommandError("Published PDF bytes could not be verified; nothing registered.")
                    locked.rendered_pdf_source_sha256 = verified_digest
                    locked.save(update_fields=["rendered_pdf", "rendered_pdf_source_sha256"])
        except CommandError:
            raise
        except Exception:
            raise CommandError(
                "PDF import could not be completed; inspect storage and registration before retrying."
            ) from None
        self.stdout.write(self.style.SUCCESS("Verified PDF preview imported."))
