"""Low-cardinality workload labels and opt-in SQL execution accounting.

No Django import, raw query values, SQL, parameters or user identifiers stored.
"""
from time import perf_counter

MEMORY_ROUTE = "/api/classes/<uuid:class_id>/memories/"
READ_ROUTES = {
    "/api/auth/me/": "account_verify",
    "/api/classes/": "class_directory",
    "/api/classes/<uuid:class_id>/": "class_detail",
    "/api/classes/<uuid:class_id>/resources/": "class_materials",
    "/api/classes/<uuid:class_id>/teaching-sessions/active/": "active_session",
    "/api/memories/<uuid:memory_id>/": "memory_detail",
    "/api/institutions/<uuid:org_id>/": "institution_overview",
    "/api/institutions/<uuid:org_id>/teacher-workspace/": "teacher_workspace",
    "/api/institutions/<uuid:org_id>/memories/<uuid:memory_id>/replay/": "institution_replay",
    "/api/notifications/": "notifications",
    "/api/resources/<uuid:resource_id>/preview/": "resource_preview",
}
# Exact matched route templates; never infer a workload from an arbitrary path.
MEDIA_READ_ROUTES = {
    "/api/resources/<uuid:resource_id>/file/": "class_original_file",
    "/api/resources/<uuid:resource_id>/rendered/": "class_rendered_pdf",
    "/api/resources/<uuid:resource_id>/pptx-media/": "class_pptx_media",
    "/api/institutions/<uuid:org_id>/memories/<uuid:memory_id>/resources/<uuid:resource_id>/file/": "institution_original_file",
    "/api/institutions/<uuid:org_id>/memories/<uuid:memory_id>/resources/<uuid:resource_id>/rendered/": "institution_rendered_pdf",
    "/api/institutions/<uuid:org_id>/memories/<uuid:memory_id>/resources/<uuid:resource_id>/pptx-media/": "institution_pptx_media",
    "/api/classroom-access/shifts/<uuid:shift_id>/teaching/materials/<uuid:resource_id>/file/": "board_original_file",
    "/api/classroom-access/shifts/<uuid:shift_id>/teaching/materials/<uuid:resource_id>/rendered/": "board_rendered_pdf",
    "/api/classroom-access/shifts/<uuid:shift_id>/teaching/materials/<uuid:resource_id>/pptx-media/": "board_pptx_media",
}
READ_ROUTES.update({
    "/api/classroom-access/rooms/lobby/": "board_lobby",
    "/api/classroom-access/lobby/": "class_lobby",
    "/api/classroom-access/shifts/<uuid:shift_id>/teaching/memory/": "board_memory_restore",
    "/api/classroom-access/shifts/<uuid:shift_id>/teaching/materials/": "board_materials",
    "/api/classroom-access/shifts/<uuid:shift_id>/teaching/materials/<uuid:resource_id>/preview/": "board_material_preview",
    "/api/teaching-sessions/<uuid:session_id>/state/": "personal_stage_read",
    "/api/teaching-sessions/<uuid:session_id>/annotations/": "personal_annotations_read",
    "/api/teaching-sessions/<uuid:session_id>/moments/": "personal_moments_read",
    "/api/library/assets/": "library_assets",
    "/api/institutions/<uuid:org_id>/classroom-day/launch/": "institution_day_launch_read",
    "/api/institutions/<uuid:org_id>/room-devices/": "institution_room_directory",
    "/api/institutions/<uuid:org_id>/memories/<uuid:memory_id>/resources/<uuid:resource_id>/preview/": "institution_material_preview",
})
# Exact method/template pairs, not raw paths, request bodies or PIN values.
WRITE_ROUTES = {
    ("POST", "/api/auth/login/"): "account_login",
    ("POST", "/api/classroom-access/login/"): "class_login",
    ("POST", "/api/classroom-access/rooms/pair/"): "board_pair",
    ("POST", "/api/classroom-access/rooms/connect/start/"): "board_connect_start",
    ("POST", "/api/classroom-access/rooms/connect/status/"): "board_connect_poll",
    ("POST", "/api/classroom-access/rooms/connect/claim/"): "board_connect_claim",
    ("POST", "/api/classroom-access/rooms/heartbeat/"): "board_heartbeat",
    ("POST", "/api/classroom-access/rooms/renew/"): "board_renew",
    ("POST", "/api/classroom-access/shifts/<uuid:shift_id>/teaching/start/"): "board_teacher_start",
    ("POST", "/api/classroom-access/shifts/<uuid:shift_id>/teaching/memory/"): "board_checkpoint",
    ("POST", "/api/classroom-access/shifts/<uuid:shift_id>/teaching/memory/finish/"): "board_memory_finish",
    ("POST", "/api/classroom-access/shifts/<uuid:shift_id>/teaching/end/"): "board_teacher_end",
    ("POST", "/api/classes/<uuid:class_id>/teaching-sessions/"): "personal_session_start",
    ("PATCH", "/api/teaching-sessions/<uuid:session_id>/state/"): "personal_stage_write",
    ("PUT", "/api/teaching-sessions/<uuid:session_id>/annotations/"): "personal_annotations_write",
    ("POST", "/api/teaching-sessions/<uuid:session_id>/moments/"): "personal_moment_write",
    ("POST", "/api/teaching-sessions/<uuid:session_id>/end/"): "personal_session_finish",
    ("POST", "/api/library/assets/"): "library_upload",
    ("POST", "/api/classes/<uuid:class_id>/resources/"): "class_material_attach",
    ("POST", "/api/institutions/<uuid:org_id>/classroom-day/launch/"): "institution_day_launch_write",
}
READ_ROUTES.update(MEDIA_READ_ROUTES)
READ_ROUTES["/api/library/storage-usage/"] = "library_original_usage"


def declared_stream_length(method, route, status, streaming, header):
    """Declared representation length only; never consume a streaming body."""
    if (method != "GET" or route not in MEDIA_READ_ROUTES or
            not 200 <= status < 300 or not streaming or
            not isinstance(header, str) or not 1 <= len(header) <= 16 or
            not header.isascii() or not header.isdecimal()):
        return None
    value = int(header)
    return value if value <= 10**15 else None


MEMORY_WORKLOADS = frozenset({
    "memory_full", "teacher_summary_one", "teacher_summary_page",
    "student_index_latest", "student_index_all", "memory_other",
})
WORKLOADS = frozenset(READ_ROUTES.values()) | frozenset(WRITE_ROUTES.values()) | MEMORY_WORKLOADS | {
    "notification_receipt", "other_read", "other_write",
}


def workload_label(method, route, params=None):
    """Use only fixed enum values; never echo a parameter or actual URL."""
    if method == "PATCH" and route == "/api/notifications/":
        return "notification_receipt"
    if method != "GET":
        return WRITE_ROUTES.get((method, route), "other_write")
    if route != MEMORY_ROUTE:
        return READ_ROUTES.get(route, "other_read")
    if params is None:
        return "memory_other"
    view = params.get("view", "")
    if view == "":
        return "memory_full"
    if view == "summary":
        if params.get("page", "1") == "1" and params.get("limit", "20") == "1":
            return "teacher_summary_one"
        return "teacher_summary_page"
    if view == "student-index":
        scope = params.get("scope", "all")
        if scope == "latest":
            return "student_index_latest"
        if scope == "all":
            return "student_index_all"
    return "memory_other"


class SQLCounter:
    """Counts default-alias cursor execute/executemany calls, including errors.

    One executemany call is one execution, not a count of affected rows.
    Elapsed time covers driver execute only, not all fetching/ORM work.
    """
    def __init__(self):
        self.calls = 0
        self.elapsed_ms = 0.0

    def __call__(self, execute, sql, params, many, context):
        started = perf_counter()
        self.calls += 1
        try:
            return execute(sql, params, many, context)
        finally:
            self.elapsed_ms += max(0.0, (perf_counter() - started) * 1000)
