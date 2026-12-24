"""Coordinator preparation routes only; no board authorization endpoints."""
from django.urls import path
from .portable_pin import PortableTeacherPinView
from .personal_routine import PersonalRoutineView, PersonalRoutineDetailView

from .lobby_views import (
    ClassCsrfView, ClassLoginView, ClassLobbyView, ClassLogoutView,
    ShiftChallengeCreateView, TeacherActivationPreviewView,
    TeacherActivationApproveView,
    TeacherManualCodeResolveView,
)
from .views import (
    ClassroomAccessStatusView, ClassCredentialIssueView, ClassShiftListCreateView, ClassShiftDetailView,
    DailyTeacherPinView, TeachingPeriodCreateView,
)
from .room_views import (
    RoomDeviceListView, RoomDevicePairCodeView, RoomDeviceRevokeView,
    RoomDeviceDetailView, RoomDeviceRestoreView, CoordinatorRoomShiftLaunchView, CoordinatorDayLaunchView, CoordinatorImmediateClassView,
    RoomDeviceAssignmentsView,
    RoomPairView, RoomLobbyView, RoomHeartbeatView, RoomSessionRenewView, RoomBoardLogoutView, RoomShiftChallengeView,
)

from .weekly_views import (
    WeeklyRoutineListCreateView, WeeklyRoutineDetailView, WeeklyRoutineSkipView,
    WeeklyRoutineDateOverrideView,
)

from .board_memory_views import BoardMemoryView, BoardMemoryFinishView, BoardMemoryFinishStatusView
from .board_memory_recovery import (
    PersonalInterruptedBoardLessonsView, PersonalInterruptedBoardLessonFinishView,
)
from .board_materials import (
    BoardTeacherMaterialsView, BoardMaterialPreviewView, BoardMaterialFileView,
    BoardMaterialRenderedView, BoardMaterialMediaView,
)

from .teaching_views import (
    InstitutionDailyClassPinView, PersonalDailyTeacherPinView,
    PersonalDailyTeacherPinRevealView,
    CoordinatorTeacherPinReadinessView,
    BoardTeacherStartView, BoardTeacherEndView,
)

from .board_connection_views import (
    BoardConnectionStartView, BoardConnectionApproveView, BoardConnectionStatusView, BoardConnectionClaimView, BoardConnectionCancelView,
)

from .independent import TeacherBoardPassView, IndependentClaimView, IndependentMemoryView

independent = "classroom-access/independent/"
desk = independent + "<uuid:shift_id>/teaching/"
urlpatterns = [
    path("classroom-access/personal-routine/", PersonalRoutineView.as_view()),
    path("classroom-access/personal-routine/<uuid:slot_id>/", PersonalRoutineDetailView.as_view()),
    path("classroom-access/teacher-daily-pin/", PortableTeacherPinView.as_view(), name="portable-teacher-pin"),
    path("classes/<uuid:class_id>/board-pin/", TeacherBoardPassView.as_view()),
    path(independent + "claim/", IndependentClaimView.as_view()),
    path(desk + "memory/", IndependentMemoryView.as_view()),
    path(desk + "memory/finish/", IndependentMemoryView.as_view(finish=True)),
    path(desk + "materials/", BoardTeacherMaterialsView.as_view(independent=True)),
    path(desk + "materials/<uuid:resource_id>/preview/", BoardMaterialPreviewView.as_view(independent=True)),
    path(desk + "materials/<uuid:resource_id>/file/", BoardMaterialFileView.as_view(independent=True)),
    path(desk + "materials/<uuid:resource_id>/rendered/", BoardMaterialRenderedView.as_view(independent=True)),
    path(desk + "materials/<uuid:resource_id>/pptx-media/", BoardMaterialMediaView.as_view(independent=True)),
    path("classroom-access/rooms/connect/start/", BoardConnectionStartView.as_view(), name="board-connect-start"),
    path("classroom-access/rooms/connect/status/", BoardConnectionStatusView.as_view(), name="board-connect-status"),
    path("classroom-access/rooms/connect/cancel/", BoardConnectionCancelView.as_view(), name="board-connect-cancel"),
    path("classroom-access/rooms/connect/claim/", BoardConnectionClaimView.as_view(), name="board-connect-claim"),
    path("institutions/<uuid:org_id>/room-devices/<uuid:room_id>/connect/", BoardConnectionApproveView.as_view(), name="board-connect-approve"),
    path(
        "institutions/<uuid:org_id>/weekly-routines/",
        WeeklyRoutineListCreateView.as_view(), name="weekly-routines",
    ),
    path(
        "institutions/<uuid:org_id>/weekly-routines/<uuid:routine_id>/",
        WeeklyRoutineDetailView.as_view(), name="weekly-routine-detail",
    ),
    path(
        "institutions/<uuid:org_id>/weekly-routines/<uuid:routine_id>/skip/",
        WeeklyRoutineSkipView.as_view(), name="weekly-routine-skip",
    ),
    path(
        "institutions/<uuid:org_id>/weekly-routines/<uuid:routine_id>/date-change/",
        WeeklyRoutineDateOverrideView.as_view(), name="weekly-routine-date-change",
    ),
    path(
        "institutions/<uuid:org_id>/classes/<uuid:class_id>/teacher-pin-status/",
        CoordinatorTeacherPinReadinessView.as_view(), name="coordinator-teacher-pin-status",
    ),
    path(
        "institutions/<uuid:org_id>/my-classroom-pin/",
        PersonalDailyTeacherPinView.as_view(), name="personal-daily-classroom-pin",
    ),
    path(
        "institutions/<uuid:org_id>/my-classroom-pin/reveal/",
        PersonalDailyTeacherPinRevealView.as_view(), name="personal-daily-classroom-pin-reveal",
    ),
    path(
        "institutions/<uuid:org_id>/classroom-shared-pin/",
        InstitutionDailyClassPinView.as_view(), name="shared-classroom-pin",
    ),
    path(
        "classroom-access/teaching/recovery/",
        PersonalInterruptedBoardLessonsView.as_view(),
        name="classroom-interrupted-board-lessons",
    ),
    path(
        "classroom-access/teaching/recovery/<uuid:session_id>/finish/",
        PersonalInterruptedBoardLessonFinishView.as_view(),
        name="classroom-interrupted-board-finish",
    ),
    path(
        "classroom-access/shifts/<uuid:shift_id>/teaching/memory/",
        BoardMemoryView.as_view(), name="board-teaching-memory",
    ),
    path(
        "classroom-access/shifts/<uuid:shift_id>/teaching/memory/finish/",
        BoardMemoryFinishView.as_view(), name="board-teaching-memory-finish",
    ),
    path(
        "classroom-access/shifts/<uuid:shift_id>/teaching/memory/finish-status/",
        BoardMemoryFinishStatusView.as_view(), name="board-teaching-memory-finish-status",
    ),
    # PIN-verified, read-only teacher materials scoped to one active board turn.
    path(
        "classroom-access/shifts/<uuid:shift_id>/teaching/materials/",
        BoardTeacherMaterialsView.as_view(), name="board-teacher-materials",
    ),
    path(
        "classroom-access/shifts/<uuid:shift_id>/teaching/materials/<uuid:resource_id>/preview/",
        BoardMaterialPreviewView.as_view(), name="board-material-preview",
    ),
    path(
        "classroom-access/shifts/<uuid:shift_id>/teaching/materials/<uuid:resource_id>/file/",
        BoardMaterialFileView.as_view(), name="board-material-file",
    ),
    path(
        "classroom-access/shifts/<uuid:shift_id>/teaching/materials/<uuid:resource_id>/rendered/",
        BoardMaterialRenderedView.as_view(), name="board-material-rendered",
    ),
    path(
        "classroom-access/shifts/<uuid:shift_id>/teaching/materials/<uuid:resource_id>/pptx-media/",
        BoardMaterialMediaView.as_view(), name="board-material-pptx-media",
    ),
    path(
        "classroom-access/shifts/<uuid:shift_id>/teaching/start/",
        BoardTeacherStartView.as_view(), name="board-teaching-start",
    ),
    path(
        "classroom-access/shifts/<uuid:shift_id>/teaching/end/",
        BoardTeacherEndView.as_view(), name="board-teaching-end",
    ),
    path("classroom-access/rooms/pair/", RoomPairView.as_view(), name="room-pair"),
    path("classroom-access/rooms/lobby/", RoomLobbyView.as_view(), name="room-lobby"),
    path("classroom-access/rooms/heartbeat/", RoomHeartbeatView.as_view(), name="room-heartbeat"),
    path("classroom-access/rooms/renew/", RoomSessionRenewView.as_view(), name="room-session-renew"),
    path("classroom-access/rooms/logout/", RoomBoardLogoutView.as_view(), name="room-logout"),
    path(
        "classroom-access/rooms/shifts/<uuid:shift_id>/activation-challenge/",
        RoomShiftChallengeView.as_view(), name="room-shift-qr",
    ),
    path(
        "institutions/<uuid:org_id>/classroom-day/launch/",
        CoordinatorDayLaunchView.as_view(), name="institution-day-launch",
    ),
    path(
        "institutions/<uuid:org_id>/room-devices/",
        RoomDeviceListView.as_view(), name="institution-room-devices",
    ),
    path(
        "institutions/<uuid:org_id>/room-devices/<uuid:room_id>/",
        RoomDeviceDetailView.as_view(), name="institution-room-detail",
    ),
    path(
        "institutions/<uuid:org_id>/room-devices/<uuid:room_id>/restore/",
        RoomDeviceRestoreView.as_view(), name="institution-room-restore",
    ),
    path(
        "institutions/<uuid:org_id>/room-devices/<uuid:room_id>/classes/<uuid:class_id>/start-now/",
        CoordinatorImmediateClassView.as_view(), name="institution-immediate-class",
    ),
    path(
        "institutions/<uuid:org_id>/room-devices/<uuid:room_id>/shifts/<uuid:shift_id>/launch/",
        CoordinatorRoomShiftLaunchView.as_view(), name="institution-room-shift-launch",
    ),
    path(
        "institutions/<uuid:org_id>/room-devices/<uuid:room_id>/pair-code/",
        RoomDevicePairCodeView.as_view(), name="institution-room-pair-code",
    ),
    path(
        "institutions/<uuid:org_id>/room-devices/<uuid:room_id>/assignments/",
        RoomDeviceAssignmentsView.as_view(), name="institution-room-assignments",
    ),
    path(
        "institutions/<uuid:org_id>/room-devices/<uuid:room_id>/revoke/",
        RoomDeviceRevokeView.as_view(), name="institution-room-revoke",
    ),
    path("classroom-access/status/", ClassroomAccessStatusView.as_view(), name="classroom-access-status"),
    path("classroom-access/csrf/", ClassCsrfView.as_view(), name="classroom-access-csrf"),
    path("classroom-access/login/", ClassLoginView.as_view(), name="classroom-access-login"),
    path("classroom-access/lobby/", ClassLobbyView.as_view(), name="classroom-access-lobby"),
    path("classroom-access/logout/", ClassLogoutView.as_view(), name="classroom-access-logout"),
    path(
        "classroom-access/shifts/<uuid:shift_id>/activation-challenge/",
        ShiftChallengeCreateView.as_view(), name="classroom-shift-challenge",
    ),
    path(
        "classroom-access/activation/preview/",
        TeacherActivationPreviewView.as_view(), name="classroom-activation-preview",
    ),
    path(
        "classroom-access/activation/manual-code/",
        TeacherManualCodeResolveView.as_view(), name="classroom-manual-code",
    ),
    path(
        "classroom-access/activation/approve/",
        TeacherActivationApproveView.as_view(), name="classroom-activation-approve",
    ),
    path(
        "institutions/<uuid:org_id>/classes/<uuid:class_id>/access-credential/",
        ClassCredentialIssueView.as_view(), name="class-access-credential-issue",
    ),
    path(
        "institutions/<uuid:org_id>/classroom-pins/<uuid:teacher_id>/",
        DailyTeacherPinView.as_view(), name="classroom-daily-pin",
    ),
    path(
        "institutions/<uuid:org_id>/classes/<uuid:class_id>/class-shifts/",
        ClassShiftListCreateView.as_view(), name="classroom-class-shifts",
    ),
    path(
        "institutions/<uuid:org_id>/classes/<uuid:class_id>/class-shifts/<uuid:shift_id>/",
        ClassShiftDetailView.as_view(), name="classroom-shift-detail",
    ),
    path(
        "institutions/<uuid:org_id>/classes/<uuid:class_id>/class-shifts/<uuid:shift_id>/periods/",
        TeachingPeriodCreateView.as_view(), name="classroom-teaching-period-create",
    ),
]
