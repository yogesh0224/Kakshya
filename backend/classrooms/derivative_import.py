"""Pure helpers for an explicitly trusted offline PPTX export import.

No database, storage backend or document parser imports. No conversion,
automatic repair or deletion of existing derivative objects.
"""
import hashlib
import math
from contextlib import contextmanager
from tempfile import SpooledTemporaryFile

MAX_EXPORT_BYTES = 60 * 1024 * 1024
COPY_CHUNK_BYTES = 1024 * 1024
SPOOL_MEMORY_BYTES = 4 * 1024 * 1024


def _bounded_chunks(source, limit):
    if type(limit) is not int or not 1 <= limit <= MAX_EXPORT_BYTES:
        raise ValueError("Invalid import byte limit.")
    size = 0
    while True:
        requested = min(COPY_CHUNK_BYTES, limit - size + 1)
        chunk = source.read(requested)
        if not isinstance(chunk, bytes) or len(chunk) > requested:
            raise ValueError("Invalid import stream.")
        if not chunk:
            break
        size += len(chunk)
        if size > limit:
            raise ValueError("Import exceeds the size limit.")
        yield chunk
    if size == 0:
        raise ValueError("Import stream is empty.")


def bounded_identity(source, *, limit=MAX_EXPORT_BYTES):
    """Return (byte count, SHA-256) from the current stream position."""
    digest = hashlib.sha256()
    size = 0
    for chunk in _bounded_chunks(source, limit):
        digest.update(chunk)
        size += len(chunk)
    return size, digest.hexdigest()


@contextmanager
def stage_import_bytes(source, *, limit=MAX_EXPORT_BYTES):
    """Detach one bounded copy for parsing and hashing the same bytes."""
    with SpooledTemporaryFile(max_size=SPOOL_MEMORY_BYTES, mode="w+b") as staged:
        for chunk in _bounded_chunks(source, limit):
            staged.write(chunk)
        staged.seek(0)
        yield staged


@contextmanager
def stage_pdf_export(source, *, limit=MAX_EXPORT_BYTES):
    """Stage the trusted PDF export; caller owns the source stream."""
    with stage_import_bytes(source, limit=limit) as staged:
        if staged.read(5) != b"%PDF-":
            raise ValueError("The export is not a PDF.")
        staged.seek(0)
        yield staged


def stored_identity_matches(storage, name, expected):
    """Reopen the actual saved key and compare length and digest.

    No provider ETag or existence check is a byte-identity proof. Missing,
    unreadable or oversized objects raise; callers must not publish/reuse.
    """
    size, digest = expected
    if (type(size) is not int or not 1 <= size <= MAX_EXPORT_BYTES
            or not isinstance(digest, str) or len(digest) != 64
            or any(c not in "0123456789abcdef" for c in digest)):
        raise ValueError("Invalid expected import identity.")
    with storage.open(name, "rb") as stored:
        return bounded_identity(stored, limit=size) == expected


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
