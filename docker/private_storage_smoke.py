"""Offline private storage read contracts; no files, provider or DB access."""
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import Mock, patch

import django
from django.conf import settings

settings.configure(
    SECRET_KEY="offline-storage-only-not-a-runtime-secret",
    INSTALLED_APPS=[],
    DATABASES={"default": {"ENGINE": "django.db.backends.dummy"}},
)
django.setup()

from botocore.exceptions import ClientError, EndpointConnectionError, ReadTimeoutError
from classrooms.private_storage import (
    STORAGE_READ_ERRORS, open_file_response, storage_read_failure, material_registration,
)
from classrooms.previews import resource_preview_manifest


def provider_error(code):
    return ClientError({"Error": {"Code": code, "Message": "private-sentinel"}}, "GetObject")


def main():
    for exc, expected in [
        (FileNotFoundError("private-sentinel"), 404),
        (provider_error("NoSuchKey"), 404),
        (provider_error("404"), 404),
        (provider_error("NoSuchBucket"), 503),
        (provider_error("AccessDenied"), 503),
        (provider_error("SlowDown"), 503),
        (PermissionError("private-sentinel"), 503),
        (EndpointConnectionError(endpoint_url="https://private-sentinel.invalid"), 503),
        (ReadTimeoutError(endpoint_url="https://private-sentinel.invalid"), 503),
    ]:
        assert isinstance(exc, STORAGE_READ_ERRORS)
        status, payload = storage_read_failure(exc)
        assert status == expected and "private-sentinel" not in str(payload)
        assert (payload.get("code") == "private_storage_unavailable") == (status == 503)

    stream = BytesIO(b"synthetic")
    field = Mock()
    field.open.return_value = stream
    response = open_file_response(field, content_type="application/pdf")
    assert not stream.closed
    response.close()
    assert stream.closed

    stream = BytesIO(b"synthetic")
    field.open.return_value = stream
    with patch("classrooms.private_storage.FileResponse", side_effect=provider_error("SlowDown")):
        try:
            open_file_response(field, content_type="application/pdf")
        except ClientError:
            assert stream.closed
        else:
            raise RuntimeError("Header construction failure suppressed.")

    # Revalidation happens after FileResponse construction, before handoff
    # to the server. A rejected response must release its storage handle.
    from django.core.exceptions import PermissionDenied
    from django.core.signals import request_finished
    stream = BytesIO(b"synthetic")
    field.open.return_value = stream
    def reject():
        assert not stream.closed
        raise PermissionDenied("synthetic revoked")
    with patch.object(request_finished, "send") as finished:
        try:
            open_file_response(field, verify=reject)
        except PermissionDenied:
            assert stream.closed
        else:
            raise RuntimeError("Post-open authorization failure suppressed.")
        finished.assert_not_called()
    stream = BytesIO(b"synthetic")
    field.open.return_value = stream
    verify = Mock()
    response = open_file_response(field, verify=verify)
    verify.assert_called_once_with()
    assert not stream.closed
    response.close()
    assert stream.closed
    print("PASS_OFFLINE_POST_OPEN_AUTHORIZATION")

    # Compare the shared registration without opening storage or importing ORM.
    registration = SimpleNamespace(
        pk="synthetic-resource", classroom_id="synthetic-class",
        uploaded_by_id="synthetic-owner", kind="pptx", name="Synthetic",
        Kind=SimpleNamespace(LINK="link"), asset_id="synthetic-asset",
        asset=SimpleNamespace(
            uploaded_by_id="synthetic-owner", kind="pptx", original_name="synthetic.pptx",
            size_bytes=9, file=SimpleNamespace(name="resource-assets/synthetic.pptx"),
            rendered_pdf=SimpleNamespace(name="private/pptx-rendered/synthetic.pdf"),
            rendered_pdf_source_sha256="a" * 64,
        ),
    )
    baseline = material_registration(registration)
    assert material_registration(registration) == baseline
    registration.asset.rendered_pdf.name = "private/pptx-rendered/replacement.pdf"
    assert material_registration(registration) != baseline
    registration.asset.rendered_pdf.name = "private/pptx-rendered/synthetic.pdf"
    assert material_registration(registration) == baseline
    registration.classroom_id = "different-class"
    assert material_registration(registration) != baseline
    print("PASS_OFFLINE_MATERIAL_REGISTRATION")

    resource = SimpleNamespace(
        id="synthetic-resource", name="Synthetic", kind="pptx", asset_id="synthetic-asset",
        Kind=SimpleNamespace(PPTX="pptx", PDF="pdf", IMAGE="image"),
        asset=SimpleNamespace(file=Mock(), rendered_pdf=Mock(),
                              rendered_pdf_source_sha256="synthetic"),
    )
    for exc in (provider_error("NoSuchKey"), provider_error("SlowDown"),
                EndpointConnectionError(endpoint_url="https://private-sentinel.invalid")):
        resource.asset.rendered_pdf.open.side_effect = exc
        original = BytesIO(b"synthetic")
        resource.asset.file.open.return_value = original
        with patch("classrooms.previews.pptx_manifest", return_value={"kind": "pptx", "page_count": 1}) as native:
            payload = resource_preview_manifest(resource)
            assert payload["kind"] == "pptx" and not payload.get("rendered")
            native.assert_called_once()
            assert original.closed

    # Some backends defer fetching until a parser reads/seeks the handle.
    derived = BytesIO(b"synthetic")
    original = BytesIO(b"synthetic")
    resource.asset.rendered_pdf.open.side_effect = None
    resource.asset.rendered_pdf.open.return_value = derived
    resource.asset.file.open.return_value = original
    with patch("classrooms.previews.pdf_manifest", side_effect=provider_error("SlowDown")), \
         patch("classrooms.previews.pptx_manifest", return_value={"kind": "pptx", "page_count": 1}):
        assert resource_preview_manifest(resource)["kind"] == "pptx"
    assert derived.closed and original.closed
    print("PASS_OFFLINE_PRIVATE_STORAGE: sanitized missing/outage, stream ownership and native PPTX fallback.")


if __name__ == "__main__":
    main()
