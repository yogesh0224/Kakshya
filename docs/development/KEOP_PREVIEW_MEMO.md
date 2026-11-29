# KEOP — bounded original document preview memo

2026-11-29 | #252 / #250

Original assets lack a stored content hash. The rendered PDF source digest
is not the derivative digest. Asset identity or file name alone cannot
prove immutable bytes. Do not introduce persistent Redis or disk caching
based on these keys.

A gated per-process memo caches only successful original PDF/PPTX manifests.
Every eligible authorized request still opens and reads the current file
(up to 2 MiB + 1 byte), hashes its bytes, and keys by resource, asset,
kind, parser version, digest and effective safety limits. On a miss,
parse the exact hashed bytes. Larger or unknown-size originals use the
existing parser path. Rendered PDF fallback remains unchanged. File errors
and parser failures are not cached. Current name and response metadata
are attached outside the memo; each cache hit returns fresh JSON objects,
so restricted board media URL rewriting cannot contaminate other responses.
All personal and board permission checks remain outside the memo.

Bounded to 32 entries, 256 KiB serialized bytes per entry, 2 MiB serialized
payload total per worker; 60-second non-sliding TTL with lazy eviction on
access, not a guaranteed deletion deadline. Actual worker memory includes
Python objects, keys, transient source bytes and decoded manifests. No
shared Redis or persistent storage. The cache can duplicate entries across
workers and retains private slide text in process memory until eviction.
No authorization decisions cached; missing/replaced source is detected
by the current open/read/hash. A file deletion does not immediately purge
old entries in inactive workers, but those entries cannot be served on
a missing-file request. No cross-resource sharing. No single-flight on
concurrent misses. The memo saves parsing work only, not storage reads,
network object downloads or media requests. Measure hit rate, parser
latency and memory before activation.

KAKSHYA_ORIGINAL_PREVIEW_MEMO_ENABLED is hard-coded False pending
measurement and integration acceptance. Seven DB-free SimpleTestCase tests
cover actual PDF parsing, changed content and scope, changed safety limits,
missing files, detached media URLs, bypass, eviction, failure. One frontend
source guard. Run:

    python backend\manage.py test classrooms.test_preview_cache.PreviewMemoTests -v 2
    python scripts\no_db_verify.py
    npm run check

No new branch/worktree/database/migration/deployment. The original cache
proposal remains a bounded experiment, not claimed production savings.
Student index parity verification was reported by owner; numeric output
not supplied. Prior experimental gates remain disabled.
