"""Selective compression for authenticated Class Memory JSON, never file bytes.

Unlike globally enabling GZipMiddleware, this leaves protected PDF/PPTX
FileResponse streams untouched. Django's standard gzip implementation adds
random padding to compressed output to limit BREACH-style length inference.
"""
from django.middleware.gzip import GZipMiddleware
from django.utils.cache import patch_vary_headers


class PrivateMemoryJsonResponseMixin:
    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "private, no-store"
        response["Pragma"] = "no-cache"
        response["X-Content-Type-Options"] = "nosniff"
        patch_vary_headers(response, ("Accept-Encoding",))
        if (
            response.status_code == 200
            and "gzip" in request.META.get("HTTP_ACCEPT_ENCODING", "").lower()
            and getattr(response, "accepted_renderer", None) is not None
            and response.accepted_renderer.format == "json"
        ):
            # DRF Response is normally rendered later in Django's response
            # lifecycle. Render it before the standard gzip middleware so
            # it can inspect bytes without ContentNotRenderedError.
            response.render()
            response = GZipMiddleware(lambda _request: response).process_response(
                request, response,
            )
        return response
