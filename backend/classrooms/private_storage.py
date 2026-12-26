"""Sanitized private file read failures for local and S3-compatible storage."""
from pathlib import PurePosixPath

from botocore.exceptions import BotoCoreError, ClientError
from django.http import FileResponse

from .file_safety import safe_upload_filename

# Provider failures are not generally OSError (e.g. AccessDenied, SlowDown,
# endpoint/connect/read timeouts). Do not treat them as invalid documents.
STORAGE_READ_ERRORS = (OSError, BotoCoreError, ClientError)


PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
SAFE_FILE_TYPES = {"application/pdf", "image/png", "image/jpeg", "image/gif", "image/webp", PPTX_MIME}


def storage_read_failure(exc):
    """Return a public status and detail, never provider exception text.

    S3 can deliberately return 403 for a missing key when ListBucket is
    denied. Treat that as unconfirmed storage availability, not proof of
    a missing object or a user's authorization failure.
    """
    missing = isinstance(exc, FileNotFoundError)
    if isinstance(exc, ClientError):
        error = exc.response.get("Error", {})
        code = error.get("Code") if isinstance(error, dict) else None
        missing = code in ("NoSuchKey", "NotFound", "404")
    if missing:
        return 404, {"detail": "Material file is unavailable."}
    return 503, {
        "code": "private_storage_unavailable",
        "detail": "Material storage is temporarily unavailable. Try again later.",
    }


def open_file_response(field, *, verify=None, **kwargs):
    """Open after authorization and close if header construction fails.

    FileResponse may seek/read size while constructing headers; S3 files may
    fetch lazily at this stage. If optional verification fails, close the
    handle without emitting request_finished for a discarded response.
    Errors after streaming starts cannot be converted to another HTTP status.
    """
    # Callers authorize the registered kind and explicitly select the MIME.
    # Never infer an active content type from the storage key or filename.
    mime = kwargs.get("content_type")
    if mime not in SAFE_FILE_TYPES:
        kwargs["content_type"] = "application/octet-stream"
        kwargs["as_attachment"] = True
    elif mime == PPTX_MIME:
        kwargs["as_attachment"] = True
    filename = kwargs.get("filename")
    if filename and not safe_upload_filename(filename):
        kwargs["filename"] = "material"
        kwargs["as_attachment"] = True
    handle = field.open("rb")
    try:
        response = FileResponse(handle, **kwargs)
        response["X-Content-Type-Options"] = "nosniff"
        response["Cache-Control"] = "private, no-store"
        if verify is not None:
            # Before handing the response to Django, allow a second access
            # check after potentially slow storage/header preparation.
            verify()
            # Only an explicitly authorized inline PDF is eligible for the
            # same-origin framing exception; the outer API middleware checks
            # the final response headers as well.
            response.kakshya_verified_inline_pdf = (
                kwargs.get("content_type") == "application/pdf"
                and not kwargs.get("as_attachment", False)
            )
        return response
    except Exception:
        try:
            handle.close()
        except Exception:
            pass
        raise


def material_registration(resource):
    """Compare registered identities, not the mutable provider bytes."""
    asset = resource.asset if resource.asset_id else None
    return (
        resource.pk, resource.classroom_id, resource.uploaded_by_id,
        resource.kind, resource.name, resource.asset_id,
        resource.source_url if resource.kind == resource.Kind.LINK else None,
        (asset.uploaded_by_id, asset.kind, asset.original_name, asset.size_bytes,
         asset.file.name, asset.rendered_pdf.name,
         asset.rendered_pdf_source_sha256) if asset else None,
    )


def safe_asset_delivery(asset, resource_kind, *, download=False):
    """Do not derive an active response MIME type from imported filenames."""
    suffix = PurePosixPath(asset.original_name).suffix.lower()
    mime = {
        "pdf": {".pdf": "application/pdf"},
        "pptx": {".pptx": PPTX_MIME},
        "image": {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
                  ".gif": "image/gif", ".webp": "image/webp"},
    }.get(resource_kind, {}).get(suffix) if asset.kind == resource_kind else None
    if not mime:
        return "application/octet-stream", True
    return mime, download or resource_kind == "pptx"
