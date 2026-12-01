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


def open_file_response(field, **kwargs):
    """Open after authorization and close if header construction fails.

    FileResponse may seek/read size while constructing headers; S3 files may
    fetch lazily at this stage. Errors after streaming starts cannot be
    converted to a different HTTP status.
    """
    handle = field.open("rb")
    try:
        return FileResponse(handle, **kwargs)
    except Exception:
        try:
            handle.close()
        except Exception:
            pass
        raise
