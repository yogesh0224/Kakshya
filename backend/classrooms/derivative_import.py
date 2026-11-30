"""Pure helpers for an explicitly trusted offline PPTX export import.

No database, storage backend or document parser imports. No conversion,
automatic repair or deletion of existing derivative objects.
"""
import math
from contextlib import contextmanager
from tempfile import SpooledTemporaryFile

MAX_EXPORT_BYTES = 60 * 1024 * 1024
COPY_CHUNK_BYTES = 1024 * 1024
SPOOL_MEMORY_BYTES = 4 * 1024 * 1024


@contextmanager
def stage_pdf_export(source, *, limit=MAX_EXPORT_BYTES):
    """Copy once, enforce the actual byte limit, validate the same copy.

    The caller owns the source stream. The bounded temporary export is
    closed even on parser, validation or storage failure. Large exports
    spill to the OS temporary directory instead of residing entirely in RAM.
    """
    if type(limit) is not int or not 1 <= limit <= MAX_EXPORT_BYTES:
        raise ValueError("Invalid export limit.")
    with SpooledTemporaryFile(max_size=SPOOL_MEMORY_BYTES, mode="w+b") as staged:
        size = 0
        while True:
            chunk = source.read(min(COPY_CHUNK_BYTES, limit - size + 1))
            if not chunk:
                break
            size += len(chunk)
            if size > limit:
                raise ValueError("PDF export exceeds the size limit.")
            staged.write(chunk)
        staged.seek(0)
        if staged.read(5) != b"%PDF-":
            raise ValueError("The export is not a PDF.")
        staged.seek(0)
        yield staged


def _positive_finite(value):
    return (not isinstance(value, bool) and isinstance(value, (int, float))
            and math.isfinite(value) and value > 0)


def validate_export_geometry(source, converted):
    source_count = source.get("page_count")
    converted_count = converted.get("page_count")
    pages = converted.get("pages")
    if (type(source_count) is not int or source_count < 1
            or type(converted_count) is not int or converted_count != source_count
            or not isinstance(pages, list) or len(pages) != source_count):
        raise ValueError("Export page count does not match the original slides.")
    width, height = source.get("width"), source.get("height")
    if not _positive_finite(width) or not _positive_finite(height):
        raise ValueError("Invalid source slide geometry.")
    aspect = width / height
    if not _positive_finite(aspect):
        raise ValueError("Invalid source slide geometry.")
    for page in pages:
        w, h = page.get("width"), page.get("height")
        ratio = page.get("aspect_ratio")
        if (not _positive_finite(w) or not _positive_finite(h)
                or not _positive_finite(ratio)
                or not math.isclose(w / h, ratio, rel_tol=1e-9)
                or abs(ratio - aspect) > max(0.04, aspect * .035)):
            raise ValueError("Export page sizes do not match the original slide ratio.")


def derivative_import_action(existing_name, existing_digest, verified_digest, exists):
    """Immutable first publication; don't silently replace historical bytes.

    A matching registration is reusable only if the referenced object exists.
    Object existence is not a proof of byte identity or readability.
    Missing/conflicting metadata needs an explicitly reviewed repair workflow.
    """
    if not existing_name and not existing_digest:
        return "publish"
    if not existing_name or existing_digest != verified_digest:
        return "review"
    return "reuse" if exists(existing_name) else "review"
