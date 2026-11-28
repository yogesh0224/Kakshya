"""Offline KEOP exact-base proof. No Django, database or persistent cache.

The projected state must come from the currently authorized, locked lesson.
A signed descriptor is not authorization and does not relax payload validation.
"""
import base64
import binascii
import hashlib
import hmac
import json
from copy import deepcopy

from keop_checkpoint_delta import LIMITS, _keys

# Bit positions are part of the versioned wire contract. Never reorder them.
FIELDS = {
    "boards": ("id", "name", "backgroundStyle", "strokes"),
    "pages": ("resourceId", "page", "strokes"),
    "visits": ("kind", "id", "client_key", "page", "strokes_snapshot",
               "background_style_snapshot", "viewportSnapshots"),
    "stage": ("mode", "id", "page"),
}
MAX_TOKEN_CHARS = 32_768
MAX_CANONICAL_BYTES = 1_750_000
DOMAIN = b"kakshya:keop:checkpoint-base:v1\x00"


def _canonical(value):
    try:
        encoded = json.dumps(value, ensure_ascii=False, sort_keys=True,
                             separators=(",", ":"), allow_nan=False).encode("utf-8")
    except (TypeError, ValueError, UnicodeError, OverflowError, RecursionError) as exc:
        raise ValueError("Invalid checkpoint base JSON") from exc
    if len(encoded) > MAX_CANONICAL_BYTES:
        raise ValueError("Checkpoint base exceeds prototype byte limit")
    return encoded


def _scope(session_id, revision, turn):
    if (not isinstance(session_id, str) or not session_id
            or type(revision) is not int or revision < 0
            or not isinstance(turn, dict)
            or set(turn) != {"shift_id", "teacher_id", "started_at",
                             "room_session_id", "lobby_session_id"}):
        raise ValueError("Invalid checkpoint scope")
    for key in ("shift_id", "teacher_id", "started_at"):
        if not isinstance(turn[key], str) or not turn[key]:
            raise ValueError("Invalid checkpoint turn")
    bindings = [turn["room_session_id"], turn["lobby_session_id"]]
    if (sum(isinstance(item, str) and bool(item) for item in bindings) != 1
            or any(item is not None and (not isinstance(item, str) or not item)
                   for item in bindings)):
        raise ValueError("Invalid checkpoint binding")
    return _canonical([session_id, revision, turn])


def _shape(value):
    if not isinstance(value, dict) or set(value) != set(FIELDS):
        raise ValueError("Invalid checkpoint base shape")
    for name in LIMITS:
        _keys(name, value[name])
    if not isinstance(value["stage"], dict):
        raise ValueError("Invalid checkpoint stage")


def _mask(name, value):
    if not isinstance(value, dict) or not set(value) <= set(FIELDS[name]):
        raise ValueError("Unsupported checkpoint fields")
    mask = sum(1 << index for index, key in enumerate(FIELDS[name]) if key in value)
    if not mask:
        raise ValueError("Empty checkpoint record")
    return mask


def _select(name, value, mask):
    if type(mask) is not int or not 0 < mask < (1 << len(FIELDS[name])):
        raise ValueError("Invalid checkpoint field mask")
    selected = [key for index, key in enumerate(FIELDS[name]) if mask & (1 << index)]
    if not isinstance(value, dict) or any(key not in value for key in selected):
        raise ValueError("Checkpoint field missing")
    return {key: value[key] for key in selected}


def _describe(projected, submitted):
    _shape(projected)
    _shape(submitted)
    descriptor = {}
    for name in LIMITS:
        positions = {key: index for index, key in enumerate(_keys(name, projected[name]))}
        entries = []
        for identity, value in zip(_keys(name, submitted[name]), submitted[name]):
            if identity not in positions:
                raise ValueError("Checkpoint identity missing from projection")
            entries.append([positions[identity], _mask(name, value)])
        descriptor[name] = entries
    descriptor["stage"] = _mask("stage", submitted["stage"])
    return descriptor


def _recover(projected, descriptor):
    _shape(projected)
    if not isinstance(descriptor, dict) or set(descriptor) != set(FIELDS):
        raise ValueError("Invalid checkpoint base descriptor")
    result = {}
    for name, limit in LIMITS.items():
        entries = descriptor[name]
        if not isinstance(entries, list) or len(entries) > limit:
            raise ValueError("Invalid checkpoint descriptor collection")
        seen = set()
        selected = []
        for entry in entries:
            if (not isinstance(entry, list) or len(entry) != 2
                    or type(entry[0]) is not int or not 0 <= entry[0] < len(projected[name])
                    or entry[0] in seen):
                raise ValueError("Invalid checkpoint descriptor index")
            index, mask = entry
            seen.add(index)
            selected.append(_select(name, projected[name][index], mask))
        _keys(name, selected)
        result[name] = selected
    result["stage"] = _select("stage", projected["stage"], descriptor["stage"])
    return result


def _signature(secret, scope, descriptor_bytes, base):
    if not isinstance(secret, bytes) or len(secret) < 32:
        raise ValueError("Checkpoint signing requires a server secret of at least 32 bytes")
    digest = hashlib.sha256(_canonical(base)).digest()
    # Length prefixes prevent ambiguity between independently encoded fields.
    message = DOMAIN + len(scope).to_bytes(4, "big") + scope
    message += len(descriptor_bytes).to_bytes(4, "big") + descriptor_bytes + digest
    return hmac.new(secret, message, hashlib.sha256).hexdigest()


def issue_base_token(projected, submitted, *, secret, session_id, revision, turn):
    """Offer a token only when the exact submitted wire shape can be recovered.

    Object key order is ignored; values, array order and omitted versus null
    fields are not. Unsupported shapes and differences require full snapshots.
    """
    try:
        scope = _scope(session_id, revision, turn)
        descriptor = _describe(projected, submitted)
        reconstructed = _recover(projected, descriptor)
        if _canonical(reconstructed) != _canonical(submitted):
            return None
        raw = _canonical(descriptor)
        signature = _signature(secret, scope, raw, reconstructed)
        token = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=") + "." + signature
        return token if len(token) <= MAX_TOKEN_CHARS else None
    except ValueError:
        return None


def recover_verified_base(projected, token, *, secret, session_id, revision, turn):
    """Rebuild a base and authenticate its exact content; reject, never guess.

    Caller must check current permissions/revision under the existing lock,
    and subsequently validate the complete reconstructed checkpoint.
    """
    if not isinstance(token, str) or not 1 <= len(token) <= MAX_TOKEN_CHARS:
        raise ValueError("Invalid checkpoint base token")
    parts = token.split(".")
    if len(parts) != 2 or len(parts[1]) != 64:
        raise ValueError("Invalid checkpoint base token")
    encoded, supplied = parts
    if not encoded or any(c not in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_" for c in encoded):
        raise ValueError("Invalid checkpoint base token encoding")
    if any(c not in "0123456789abcdef" for c in supplied):
        raise ValueError("Invalid checkpoint base signature")
    try:
        raw = base64.b64decode(encoded + "=" * (-len(encoded) % 4),
                               altchars=b"-_", validate=True)
        if base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=") != encoded:
            raise ValueError("Noncanonical checkpoint token")
        descriptor = json.loads(raw)
        if _canonical(descriptor) != raw:
            raise ValueError("Noncanonical checkpoint descriptor")
    except (binascii.Error, UnicodeError, ValueError, RecursionError) as exc:
        raise ValueError("Invalid checkpoint base descriptor") from exc
    scope = _scope(session_id, revision, turn)
    base = _recover(projected, descriptor)
    expected = _signature(secret, scope, raw, base)
    if not hmac.compare_digest(expected, supplied):
        raise ValueError("Checkpoint base no longer matches")
    return deepcopy(base)
