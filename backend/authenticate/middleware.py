from django.http import JsonResponse


EXEMPT_PATHS = {
    "/api/auth/csrf/",
    "/api/auth/login/",
    "/api/auth/logout/",
    "/api/auth/me/",
    "/api/auth/change-password/",
}


class RequirePasswordChangeMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, "user", None)
        if (
            request.path.startswith("/api/")
            and request.path not in EXEMPT_PATHS
            and user
            and user.is_authenticated
            and getattr(user, "must_change_password", False)
        ):
            return JsonResponse(
                {
                    "detail": "Change your temporary password before continuing.",
                    "code": "password_change_required",
                },
                status=403,
            )

        return self.get_response(request)
