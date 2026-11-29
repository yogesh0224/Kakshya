"""Bounded process-local original document preview memoization.

Call only after current endpoint authorization, with an already-open file.
Never caches permission decisions, rendered fallback, errors or file bytes.
"""
from collections import OrderedDict
from hashlib import sha256
from io import BytesIO
import json
from threading import Lock
from time import monotonic

from django.conf import settings

MAX_SOURCE_BYTES = 2 * 1024 * 1024
MAX_CACHE_BYTES = 2 * 1024 * 1024
MAX_ENTRY_BYTES = 256 * 1024
MAX_ENTRIES = 32
TTL_SECONDS = 60
PARSER_VERSION = 1

# Include effective parser safety limits: lowering a bound cannot reuse a
# manifest validated with a different policy in the same process.
_LIMITS = (
    ("KAKSHYA_PDF_MAX_PREVIEW_PAGES", 400),
    ("KAKSHYA_PPTX_MAX_ENTRIES", 1500),
    ("KAKSHYA_PPTX_MAX_SLIDES", 300),
    ("KAKSHYA_PPTX_MAX_XML_BYTES", 4 * 1024 * 1024),
    ("KAKSHYA_PPTX_MAX_MEMBER_BYTES", 25 * 1024 * 1024),
    ("KAKSHYA_PPTX_MAX_UNCOMPRESSED_BYTES", 100 * 1024 * 1024),
    ("KAKSHYA_PPTX_MAX_RATIO", 500),
)


class PreviewMemo:
    def __init__(self):
        self._entries = OrderedDict()
        self._bytes = 0
        self._lock = Lock()

    def _drop(self, key):
        _, payload = self._entries.pop(key)
        self._bytes -= len(payload)

    def _purge(self, now):
        for key, (expires, _) in list(self._entries.items()):
            if expires <= now:
                self._drop(key)

    def get(self, key):
        with self._lock:
            self._purge(monotonic())
            entry = self._entries.get(key)
            if entry is None:
                return None
            self._entries.move_to_end(key)
            payload = entry[1]
        # Return detached data: board endpoints rewrite scoped media URLs.
        return json.loads(payload)

    def put(self, key, manifest):
        try:
            payload = json.dumps(manifest, ensure_ascii=False, separators=(",", ":"),
                                 allow_nan=False).encode("utf-8")
        except (TypeError, ValueError, UnicodeError, RecursionError):
            return
        if len(payload) > min(MAX_ENTRY_BYTES, MAX_CACHE_BYTES):
            return
        with self._lock:
            now = monotonic()
            self._purge(now)
            if key in self._entries:
                self._drop(key)
            while self._entries and (
                len(self._entries) >= MAX_ENTRIES or self._bytes + len(payload) > MAX_CACHE_BYTES
            ):
                self._drop(next(iter(self._entries)))
            self._entries[key] = (now + TTL_SECONDS, payload)
            self._bytes += len(payload)


_memo = PreviewMemo()


def original_preview(resource, handle, parser):
    if not getattr(settings, "KAKSHYA_ORIGINAL_PREVIEW_MEMO_ENABLED", False):
        return parser(handle)
    # Skip known large files without a second read. Metadata is only an
    # eligibility hint, never a content/version proof.
    size = resource.asset.size_bytes
    if type(size) is not int or not 0 < size <= MAX_SOURCE_BYTES:
        return parser(handle)
    handle.seek(0)
    data = handle.read(MAX_SOURCE_BYTES + 1)
    if len(data) > MAX_SOURCE_BYTES:
        handle.seek(0)
        return parser(handle)
    # Parse exactly the hashed bytes on miss, not a second mutable file read.
    # Keep cache scoped to a resource/asset; no cross-tenant reuse.
    key = (
        PARSER_VERSION, str(resource.pk), str(resource.asset_id), resource.kind,
        sha256(data).digest(), tuple(getattr(settings, name, default) for name, default in _LIMITS),
    )
    hit = _memo.get(key)
    if hit is not None:
        return hit
    manifest = parser(BytesIO(data))
    _memo.put(key, manifest)
    return manifest
