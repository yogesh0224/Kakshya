from django.urls import path

from .support_views import SupportCaseDetailView, SupportCaseListCreateView


urlpatterns = [
    path("cases/", SupportCaseListCreateView.as_view(), name="support-cases"),
    path("cases/<uuid:case_id>/", SupportCaseDetailView.as_view(), name="support-case-detail"),
]
