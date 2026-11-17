"""Response headers for permission-gated classroom files and metadata.

These responses may describe private teaching files, resource names or saved
lesson content. Browser/CDN caching must not outlive the membership check.
This does NOT make public object-storage buckets or reverse-proxy media
aliases private: infrastructure must enforce those boundaries separately.
"""


class PrivateClassroomResponseMixin:
    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "private, no-store"
        response["Pragma"] = "no-cache"
        response["X-Content-Type-Options"] = "nosniff"
        return response
