"""Sanitized private file read failures for local and S3-compatible storage."""
from botocore.exceptions import BotoCoreError, ClientError
from django.http import FileResponse

# Provider failures are not generally OSError (e.g. AccessDenied, SlowDown,
# endpoint/connect/read timeouts). Do not treat them as invalid documents.
STORAGE_READ_ERRORS = (OSError, BotoCoreError, ClientError)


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
    # Never render unsupported historical types as active browser documents.
    filename = kwargs.get("filename")
    if filename is not None:
        suffix = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
        types = {
            "pdf": "application/pdf",
            "png": "image/png",
            "jpg": "image/jpeg",
            "jpeg": "image/jpeg",
            "webp": "image/webp",
            "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        }
        kwargs["content_type"] = types.get(suffix, "application/octet-stream")
        if suffix not in types or suffix == "pptx":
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
