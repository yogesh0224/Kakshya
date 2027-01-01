"""Production-only process liveness; all application URLs unchanged."""
from django.http import JsonResponse
from django.urls import path
from django.views.decorators.http import require_safe
from .urls import handler500, urlpatterns as application_urls


@require_safe
def healthz(request):
    response = JsonResponse({"status": "alive"})
    response["Cache-Control"] = "no-store"
    return response


urlpatterns = [path("healthz", healthz), *application_urls]
