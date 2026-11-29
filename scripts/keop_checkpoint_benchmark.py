#!/usr/bin/env python3
"""KEOP synthetic checkpoint cost benchmark. No Django, database, HTTP or files written."""
import argparse
import copy
import json
from pathlib import Path
import statistics
import subprocess
import sys
from time import perf_counter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from classroom_access.checkpoint_base import issue_base_token, recover_verified_base
from classroom_access.checkpoint_delta import reconstruct_checkpoint

# Synthetic fixed scope/key only. Never read Django settings or production secrets.
SCOPE = {
    "secret": b"synthetic-benchmark-not-a-production-key" * 2,
    "session_id": "00000000-0000-4000-8000-000000000001",
    "revision": 7,
    "turn": {
        "shift_id": "synthetic-shift", "teacher_id": "synthetic-teacher",
        "started_at": "2026-11-29T00:00:00+00:00",
        "room_session_id": "synthetic-room", "lobby_session_id": None,
    },
}


def encoded(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"),
                      allow_nan=False).encode("utf-8")


def strokes(count):
    return [
        {"id": f"stroke-{i}", "tool": "pen",
         "points": [{"x": ((i + p) % 99 + 1) / 100, "y": ((i + 2 * p) % 99 + 1) / 100}
                    for p in range(12)]}
        for i in range(count)
    ]


def lesson(visits, count):
    board = {"id": "board-1", "name": "Whiteboard 1",
             "backgroundStyle": "grid", "strokes": strokes(count)}
    return {
        "boards": [board],
        "pages": [],
        "visits": [
            {"kind": "whiteboard", "id": "board-1", "client_key": f"board-visit:{i}",
             "strokes_snapshot": strokes(4), "background_style_snapshot": "grid"}
            for i in range(visits)
        ],
        "stage": {"mode": "whiteboard", "id": "board-1", "page": 1},
    }


def cases():
    # Small, one growing board, and multi-visit history. Each is one save
    # after a confirmed base, not a production distribution.
    for name, visits, count in (
        ("small", 0, 1), ("single-growing-board", 0, 400),
        ("history-10", 10, 20), ("history-100", 100, 20),
        ("history-400", 400, 20),
    ):
        base = lesson(visits, count)
        next_snapshot = copy.deepcopy(base)
        next_snapshot["boards"][0]["strokes"] = strokes(count + 1)
        yield name, base, next_snapshot
    base = lesson(100, 20)
    next_snapshot = copy.deepcopy(base)
    next_snapshot["boards"][0]["strokes"] = []
    yield "erase-history-100", base, next_snapshot
    base = lesson(100, 20)
    next_snapshot = copy.deepcopy(base)
    next_snapshot["boards"].append({
        "id": "board-2", "name": "Whiteboard 2", "backgroundStyle": "grid", "strokes": [],
    })
    next_snapshot["visits"].append({
        "kind": "whiteboard", "id": "board-2", "client_key": "board-visit:new",
    })
    next_snapshot["stage"]["id"] = "board-2"
    yield "new-board-and-visit", base, next_snapshot
    base = lesson(100, 20)
    next_snapshot = copy.deepcopy(base)
    next_snapshot["boards"][0]["strokes"] = strokes(21)
    # Real restore projection may differ; force token refusal for this case.
    yield "unrecoverable-base", base, next_snapshot


def time_call(function, repeats):
    values = []
    result = None
    for _ in range(repeats):
        start = perf_counter()
        result = function()
        values.append((perf_counter() - start) * 1000)
    return result, round(statistics.median(values), 3)


def projected(snapshot):
    # Model restore-only fields without changing submitted fields.
    result = copy.deepcopy(snapshot)
    for visit in result["visits"]:
        visit.setdefault("page", None)
        visit.setdefault("strokes_snapshot", [])
        visit.setdefault("background_style_snapshot", "grid")
    return result


def prepare(repeats):
    rows = []
    for name, base, next_snapshot in cases():
        projection = projected(base)
        if name == "unrecoverable-base":
            projection["boards"][0]["strokes"] = []
        token, issue_ms = time_call(
            lambda: issue_base_token(projection, base, **SCOPE), repeats,
        )
        rows.append({
            "name": name, "base": base, "next": next_snapshot,
            "projection": projection, "base_token": token,
            "base_issue_ms": issue_ms,
        })
    return rows


def run_node(rows, repeats):
    # Use actual JS planner/JSON.stringify rather than approximating UTF-8
    # from Python. IPC and process startup are excluded from planner timings.
    input_rows = [
        {"name": row["name"], "base": row["base"], "next": row["next"],
         "token": row["base_token"]} for row in rows
    ]
    payload = {"rows": input_rows, "repeats": repeats,
               "sessionId": SCOPE["session_id"], "revision": SCOPE["revision"]}
    process = subprocess.run(
        ["node", str(ROOT / "scripts" / "keop_checkpoint_benchmark.mjs")],
        input=encoded(payload), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        cwd=ROOT, check=True, timeout=120,
    )
    return json.loads(process.stdout)


def analyze(rows, plans, repeats):
    if [row["name"] for row in rows] != [plan["name"] for plan in plans]:
        raise ValueError("Planner returned unexpected case order")
    report = []
    for row, plan in zip(rows, plans):
        delta = plan["delta"]
        restore_ms = rebuild_ms = None
        if delta is not None:
            token = row["base_token"]
            if token is None:
                raise ValueError("Delta without signed proof")
            base, restore_ms = time_call(
                lambda: recover_verified_base(row["projection"], token, **SCOPE), repeats,
            )
            rebuilt, rebuild_ms = time_call(
                lambda: reconstruct_checkpoint(
                    base, delta, session_id=SCOPE["session_id"],
                    revision=SCOPE["revision"], base_token=token,
                ), repeats,
            )
            if encoded(rebuilt) != encoded(row["next"]):
                # Object-key ordering is not material to the wire contract.
                if json.dumps(rebuilt, sort_keys=True, allow_nan=False) != json.dumps(
                    row["next"], sort_keys=True, allow_nan=False,
                ):
                    raise ValueError("Reconstructed payload differs")
        new_scope = {**SCOPE, "revision": SCOPE["revision"] + 1}
        next_projection = projected(row["next"])
        next_token, next_issue_ms = time_call(
            lambda: issue_base_token(next_projection, row["next"], **new_scope), repeats,
        )
        baseline_receipt = {"saved": True, "session_id": SCOPE["session_id"],
                            "revision": new_scope["revision"]}
        experimental_receipt = dict(baseline_receipt)
        if next_token is not None:
            experimental_receipt["base_token"] = next_token
        baseline_total = plan["full_bytes"] + len(encoded(baseline_receipt))
        experimental_total = plan["request_bytes"] + len(encoded(experimental_receipt))
        report.append({
            "case": row["name"],
            "base_proof_available": row["base_token"] is not None,
            "mode": "delta" if delta is not None else "full",
            "base_token_bytes": len(row["base_token"] or ""),
            "next_token_bytes": len(next_token or ""),
            "full_request_bytes": plan["full_bytes"],
            "experimental_request_bytes": plan["request_bytes"],
            "baseline_roundtrip_json_bytes": baseline_total,
            "experimental_roundtrip_json_bytes": experimental_total,
            "roundtrip_bytes_avoided": baseline_total - experimental_total,
            "roundtrip_reduction_pct": round(100 * (baseline_total - experimental_total) / baseline_total, 2),
            "planner_median_ms": plan["planner_ms"],
            "prior_proof_issue_median_ms": row["base_issue_ms"],
            "proof_recover_median_ms": restore_ms,
            "reconstruction_median_ms": rebuild_ms,
            "next_proof_issue_median_ms": next_issue_ms,
        })
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repeats", type=int, default=5)
    args = parser.parse_args()
    if not 1 <= args.repeats <= 20:
        parser.error("--repeats must be 1-20")
    rows = prepare(args.repeats)
    plans = run_node(rows, args.repeats)
    print(json.dumps({
        "scope": "synthetic uncompressed JSON; no Django/DB/HTTP or native validation",
        "repeats": args.repeats,
        "cases": analyze(rows, plans, args.repeats),
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
