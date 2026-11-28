"""KEOP checkpoint delta reconstruction prototype; no Django or DB access.

Not an endpoint, authorization check, or replacement for validate_checkpoint.
Only call with an exact server-confirmed base under its lesson/revision scope.
"""
from copy import deepcopy

LIMITS = {"boards": 20, "pages": 160, "visits": 400}


def _nonempty(value):
    return isinstance(value, str) and bool(value)


def _page(value):
    return type(value) is int and 1 <= value <= 400


def _identity(collection, row):
    if not isinstance(row, dict):
        raise ValueError("Invalid checkpoint record")
    if collection == "boards" and _nonempty(row.get("id")):
        return (row["id"],)
    if collection == "pages" and _nonempty(row.get("resourceId")) and _page(row.get("page")):
        return (row["resourceId"], row["page"])
    if collection == "visits" and _nonempty(row.get("client_key")) and _nonempty(row.get("id")):
        if row.get("kind") == "whiteboard":
            return (row["client_key"], row["kind"], row["id"])
        if row.get("kind") == "resource" and _page(row.get("page")):
            return (row["client_key"], row["kind"], row["id"], row["page"])
    raise ValueError("Invalid checkpoint identity")


def _keys(collection, rows):
    if not isinstance(rows, list) or len(rows) > LIMITS[collection]:
        raise ValueError("Invalid checkpoint collection")
    identities = [_identity(collection, row) for row in rows]
    unique = [key[0] if collection == "visits" else key for key in identities]
    if len(set(unique)) != len(unique):
        raise ValueError("Duplicate checkpoint identity")
    return identities


def reconstruct_checkpoint(base, delta, *, session_id, revision, base_token):
    """Return a detached full snapshot or reject; never mutate the base.

    This structural reconstruction deliberately leaves ink, viewport-prefix,
    authorization, payload-byte and semantic checks to the native validator
    and persistence layer. It must not be used on an unverified base.
    """
    if (not isinstance(delta, dict)
            or set(delta) != {"version", "session_id", "expected_revision", "base_token", "changes", "stage"}
            or type(delta["version"]) is not int or delta["version"] != 1
            or type(revision) is not int or revision < 0
            or type(delta["expected_revision"]) is not int
            or delta["expected_revision"] != revision
            or not _nonempty(session_id) or delta["session_id"] != session_id
            or not _nonempty(base_token) or delta["base_token"] != base_token):
        raise ValueError("Checkpoint base scope mismatch")
    if (not isinstance(base, dict) or set(base) != {*LIMITS, "stage"}
            or not isinstance(base["stage"], dict) or not isinstance(delta["stage"], dict)
            or not isinstance(delta["changes"], dict) or not set(delta["changes"]) <= set(LIMITS)):
        raise ValueError("Invalid checkpoint structure")
    result = {}
    for collection, limit in LIMITS.items():
        rows = base[collection]
        identities = _keys(collection, rows)
        out = list(rows)
        if collection in delta["changes"]:
            patch = delta["changes"][collection]
            if (not isinstance(patch, dict) or set(patch) != {"base_count", "updates"}
                    or type(patch["base_count"]) is not int or patch["base_count"] != len(rows)
                    or not isinstance(patch["updates"], list) or not 1 <= len(patch["updates"]) <= limit):
                raise ValueError("Invalid checkpoint patch")
            previous = -1
            for edit in patch["updates"]:
                if (not isinstance(edit, dict) or set(edit) != {"index", "value"}
                        or type(edit["index"]) is not int or not previous < edit["index"] <= len(out)):
                    raise ValueError("Invalid or unordered checkpoint edit")
                index = edit["index"]
                identity = _identity(collection, edit["value"])
                if index < len(rows):
                    if identity != identities[index]:
                        raise ValueError("Checkpoint identity changed")
                    out[index] = edit["value"]
                else:
                    if len(out) >= limit:
                        raise ValueError("Checkpoint collection limit")
                    out.append(edit["value"])
                previous = index
        _keys(collection, out)
        result[collection] = out
    result["stage"] = delta["stage"]
    return deepcopy(result)
