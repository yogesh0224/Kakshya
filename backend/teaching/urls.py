from django.urls import path

from .realtime_views import MediaTokenView, MediaStatusView, LiveCommunicationView

from .views import (
    ActiveTeachingSessionView,
    AnnotationDocumentView,
    ClassMemoryDetailView,
    ClassMemoryListView,
    EndTeachingSessionView,
    StartTeachingSessionView,
    TeachingMomentCreateView,
    TeachingSessionStateView,
    WhiteboardListCreateView,
)


urlpatterns = [
    path("teaching/media/status/", MediaStatusView.as_view(), name="teaching-media-status"),
    path("teaching-sessions/<uuid:session_id>/media-token/", MediaTokenView.as_view(), name="teaching-media-token"),
    path("teaching-sessions/<uuid:session_id>/communication/", LiveCommunicationView.as_view(), name="teaching-live-communication"),
    path(
        "classes/<uuid:class_id>/teaching-sessions/",
        StartTeachingSessionView.as_view(),
        name="teaching-session-start",
    ),
    path(
        "classes/<uuid:class_id>/teaching-sessions/active/",
        ActiveTeachingSessionView.as_view(),
        name="teaching-session-active",
    ),
    path(
        "teaching-sessions/<uuid:session_id>/state/",
        TeachingSessionStateView.as_view(),
        name="teaching-session-state",
    ),
    path(
        "teaching-sessions/<uuid:session_id>/whiteboards/",
        WhiteboardListCreateView.as_view(),
        name="teaching-session-whiteboards",
    ),
    path(
        "teaching-sessions/<uuid:session_id>/moments/",
        TeachingMomentCreateView.as_view(),
        name="teaching-session-moments",
    ),
    path(
        "teaching-sessions/<uuid:session_id>/annotations/",
        AnnotationDocumentView.as_view(),
        name="teaching-session-annotations",
    ),
    path(
        "teaching-sessions/<uuid:session_id>/end/",
        EndTeachingSessionView.as_view(),
        name="teaching-session-end",
    ),
    path(
        "classes/<uuid:class_id>/memories/",
        ClassMemoryListView.as_view(),
        name="class-memory-list",
    ),
    path(
        "memories/<uuid:memory_id>/",
        ClassMemoryDetailView.as_view(),
        name="class-memory-detail",
    ),
]
