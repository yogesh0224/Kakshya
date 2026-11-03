"""Register a trusted PDF export of a PPTX asset; never run Office in Django."""
import hashlib
from pathlib import Path

from django.core.files import File
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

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
        except (ResourceAsset.DoesNotExist, ValueError) as error:
            raise CommandError("Unknown PPTX asset ID.") from error
        if asset.kind != ResourceAsset.Kind.PPTX or not asset.file:
            raise CommandError("Only existing uploaded PPTX assets can be converted.")

        pdf_path = Path(options["pdf"])
        if not pdf_path.is_file() or not 0 < pdf_path.stat().st_size <= 60 * 1024 * 1024:
            raise CommandError("PDF export missing, empty or larger than 60 MiB.")
        with pdf_path.open("rb") as exported:
            if exported.read(5) != b"%PDF-":
                raise CommandError("The export is not a PDF.")
            exported.seek(0)
            try:
                converted = pdf_manifest(exported)
            except Exception as error:
                raise CommandError("Cannot read the rendered PDF.") from error

        digest = hashlib.sha256()
        with asset.file.open("rb") as original:
            for chunk in iter(lambda: original.read(1024 * 1024), b""):
                digest.update(chunk)
            original.seek(0)
            source = pptx_manifest(original, str(asset.pk))
        if not source["page_count"] or converted["page_count"] != source["page_count"]:
            raise CommandError("Export page count does not match the original slides.")
        aspect = source["width"] / max(source["height"], 1)
        if any(abs(page["aspect_ratio"] - aspect) > max(0.04, aspect * .035)
               for page in converted["pages"]):
            raise CommandError("Export page sizes do not match the original slide ratio.")

        with transaction.atomic():
            locked = ResourceAsset.objects.select_for_update().get(pk=asset.pk)
            if locked.file.name != asset.file.name:
                raise CommandError("The source PPTX changed during verification.")
            if locked.rendered_pdf_source_sha256 == digest.hexdigest() and locked.rendered_pdf:
                self.stdout.write("Already imported for this source.")
                return
            with pdf_path.open("rb") as exported:
                locked.rendered_pdf.save(
                    str(asset.pk) + "/" + digest.hexdigest() + ".pdf",
                    File(exported), save=False,
                )
            locked.rendered_pdf_source_sha256 = digest.hexdigest()
            locked.save(update_fields=["rendered_pdf", "rendered_pdf_source_sha256"])
        self.stdout.write(self.style.SUCCESS("Verified PDF preview imported."))
