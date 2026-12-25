"""HTTP cache policy for the shared classroom and account APIs."""


class PrivateApiResponseMiddleware:
    """Apply the same policy to API views and early middleware responses.

    Do not read the body or session. This also covers streaming downloads,
    login responses, permission errors and responses after session expiry.
    Explicit offline storage is managed separately by the frontend.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.path_info.startswith("/api/") or request.path_info == "/api":
            response["Cache-Control"] = "private, no-store"
            response["Pragma"] = "no-cache"
            response["X-Content-Type-Options"] = "nosniff"
        return response
