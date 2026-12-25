"""Aggregate stored lesson ink, including copied visit snapshots.

Call inside the transaction holding the TeachingSession row lock. Count bytes
in SQL, not by loading every stroke into the API worker. The budget excludes
bounded metadata and stage/viewport data, which have their own limits.
"""
from django.core.exceptions import ValidationError
from django.db.models import BigIntegerField, Func, Sum, TextField
from django.db.models.functions import Cast

MAX_SESSION_INK_BYTES = 16 * 1024 * 1024


class JsonTextBytes(Func):
    function = "OCTET_LENGTH"
    output_field = BigIntegerField()

    def as_sqlite(self, compiler, connection, **extra_context):
        return self.as_sql(compiler, connection,
                           template="LENGTH(CAST(%(expressions)s AS BLOB))",
                           **extra_context)


def _bytes(queryset, name):
    return queryset.aggregate(total=Sum(JsonTextBytes(Cast(name, TextField()))))["total"] or 0


def stored_ink_bytes(session):
    return (_bytes(session.annotation_documents.all(), "strokes")
            + _bytes(session.moments.all(), "strokes_snapshot"))


def enforce_ink_budget(session, previous):
    current = stored_ink_bytes(session)
    # Older lessons over the new limit can shrink, retry or finish. Never
    # silently discard acknowledged handwriting to get back under the cap.
    if current > MAX_SESSION_INK_BYTES and current > previous:
        raise ValidationError("This lesson has reached its saved ink limit. Finish and save it before continuing in a new lesson.")
