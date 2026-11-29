# KEOP — checkpoint protocol cost benchmark (phase 5a)

2026-11-29 | #252 / #294

The earlier 59% fixture used a placeholder proof, ignored acknowledgement
cost, and did not exercise growing single-target lessons. This benchmark
uses the real Python HMAC proof and recovery, real JS planner via Node,
and actual reconstruction with synthetic inputs. It compares baseline full
JSON request + saved receipt against experimental request (including
request_base or signed delta) + receipt with new proof. No raw ink or tokens
in output. Eight cases include 10/100/400 visits, small and large single
target, erasure, append and proof refusal. Median timings are in-process,
excluding Node launch/IPC; client timing includes snapshot detachment.
The prior proof issue is reported separately from current recovery,
reconstruction and new proof issue. The fixture is deterministic; times
vary by device. A negative avoided-byte count is an intentional result.

Run on the existing checkout, without Django, DB or HTTP:

    python scripts\keop_checkpoint_benchmark.py --repeats 5
    python -m unittest discover -s tests -p "test_keop_checkpoint*.py" -v
    python scripts\no_db_verify.py
    npm run check

Node must be on PATH. The benchmark does not validate native checkpoint
ink/viewport semantics, query performance, lock duration, PostgreSQL
normalization or concurrent authorization. Its modeled projection fills
restore-only visit fields but is not a real database projection. No browser
memory/peak RAM or actual wire compression measured. Real deployment may
have different proof availability and receipt sizes. Do not infer production
CPU/net savings or enable either gate based on this script alone.

Acceptance remains blocked on ambiguous-save reconciliation, isolated
integration tests and end-to-end replay/recovery/permissions on devices.
Both flags remain false. No new branch/worktree/database/migration/deployment.
