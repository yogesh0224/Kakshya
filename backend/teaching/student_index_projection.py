"""PostgreSQL metadata-only projection for saved student history.

Never authorizes a resource. The existing Python visibility checks remain
the authority. Only fixed SQL and an ORM-resolved column, no user SQL input.
"""
from types import SimpleNamespace

from django.db.models import F, Func, JSONField


class StudentIndexSnapshot(Func):
    # Only the snapshot column is supported. Its compiled expression has no
    # bind parameters, and may be referenced multiple times in this template.
    template = """jsonb_build_object(
        'started_at', CASE WHEN jsonb_typeof(%(expressions)s -> 'started_at') = 'string'
            THEN %(expressions)s -> 'started_at' ELSE '""'::jsonb END,
        'ended_at', CASE WHEN jsonb_typeof(%(expressions)s -> 'ended_at') = 'string'
            THEN %(expressions)s -> 'ended_at' ELSE '""'::jsonb END,
        'trace', COALESCE((
            SELECT jsonb_agg(
                CASE WHEN moment.value ->> 'kind' = 'resource'
                    THEN jsonb_build_object('kind', 'resource', 'resource',
                        jsonb_build_object('id', moment.value -> 'resource' -> 'id'))
                    ELSE jsonb_build_object('kind', 'whiteboard', 'whiteboard',
                        jsonb_build_object('id', true))
                END ORDER BY moment.ordinality)
            FROM jsonb_array_elements(
                CASE WHEN jsonb_typeof(%(expressions)s -> 'trace') = 'array'
                    THEN %(expressions)s -> 'trace' ELSE '[]'::jsonb END
            ) WITH ORDINALITY AS moment(value, ordinality)
            WHERE jsonb_typeof(moment.value) = 'object'
              AND (
                (moment.value -> 'kind' = '"resource"'::jsonb
                 AND jsonb_typeof(moment.value -> 'resource') = 'object'
                 AND jsonb_typeof(moment.value -> 'resource' -> 'id') = 'string'
                 AND moment.value -> 'resource' -> 'id' <> '""'::jsonb)
                OR
                (moment.value -> 'kind' = '"whiteboard"'::jsonb
                 AND jsonb_typeof(moment.value -> 'whiteboard') = 'object'
                 AND moment.value -> 'whiteboard' -> 'id'
                     NOT IN ('null'::jsonb, 'false'::jsonb, '0'::jsonb,
                             '""'::jsonb, '[]'::jsonb, '{}'::jsonb))
              )
        ), '[]'::jsonb)
    )"""

    def __init__(self):
        super().__init__(F("snapshot"), output_field=JSONField())

    def as_sql(self, compiler, connection, **extra_context):
        if connection.vendor != "postgresql":
            raise NotImplementedError("StudentIndexSnapshot requires PostgreSQL")
        return super().as_sql(compiler, connection, **extra_context)


def compact_student_snapshot(source):
    """Python reference shape for read-only parity checks, not authorization.

    Non-string resource IDs cannot equal a canonical UUID string in the
    existing visibility set. Whiteboard presence uses JSON/Python truthiness.
    Retain exact strings (including malformed or noncanonical UUID spellings)
    so the existing authorization and exact-match rules remain unchanged.
    """
    source = source if isinstance(source, dict) else {}
    trace = source.get("trace")
    result = {"trace": []}
    for key in ("started_at", "ended_at"):
        result[key] = source[key] if isinstance(source.get(key), str) else ""
    for item in trace if isinstance(trace, list) else []:
        if not isinstance(item, dict):
            continue
        if item.get("kind") == "resource":
            resource = item.get("resource")
            if isinstance(resource, dict) and isinstance(resource.get("id"), str) and resource["id"]:
                result["trace"].append({"kind": "resource", "resource": {"id": resource["id"]}})
        elif item.get("kind") == "whiteboard":
            board = item.get("whiteboard")
            if isinstance(board, dict) and board.get("id"):
                result["trace"].append({"kind": "whiteboard", "whiteboard": {"id": True}})
    return result


def student_index_rows(memories, *, projected):
    rows = memories.order_by("-created_at", "-id")
    if projected:
        return rows.annotate(index_snapshot=StudentIndexSnapshot()).values(
            "id", "classroom_id", "title", "created_at", "index_snapshot",
        )
    return rows.only("id", "classroom_id", "title", "created_at", "snapshot")


def index_record(row):
    # No deferred model fields can accidentally load the original snapshot.
    return SimpleNamespace(
        pk=row["id"], classroom_id=row["classroom_id"],
        title=row["title"], created_at=row["created_at"], snapshot=row["index_snapshot"],
    )
