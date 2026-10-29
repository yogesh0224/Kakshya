from django.contrib import admin
from django.urls import include, path


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include("authenticate.urls")),
    path("api/admin/", include("operations.urls")),
    path("api/support/", include("operations.support_urls")),
    path("api/", include("classrooms.urls")),
    path("api/", include("teaching.urls")),
]
