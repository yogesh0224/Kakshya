from django.urls import path

from .institution_onboarding_views import MyInstitutionAccessRequestsView


urlpatterns = [
    path("requests/", MyInstitutionAccessRequestsView.as_view(),
         name="my-institution-access-requests"),
]
