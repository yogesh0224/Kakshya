from django.contrib import admin
from django.urls import include, path


handler500 = "kakshya.availability.api_server_error"

urlpatterns = [
    path("site-control-4d8b6e20/", admin.site.urls),
    path("api/auth/", include("authenticate.urls")),
    path("api/admin/", include("operations.urls")),
    path("api/institution-access/", include("operations.institution_access_urls")),
    path("api/support/", include("operations.support_urls")),
    path("api/", include("classrooms.urls")),
    path("api/", include("teaching.urls")),
    path("api/", include("classroom_access.urls")),
]
