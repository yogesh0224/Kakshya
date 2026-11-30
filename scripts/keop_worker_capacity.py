"""Offline direct synchronous worker/connection/RAM planning arithmetic.

Inputs are explicit operator assumptions; no Django, provider, DB or process
manager access. The result is not a measured worker count or deployment gate.
"""
import argparse
import json
import sys

# Prevent nonsensical or unbounded CLI/programmatic inputs. MiB are binary.
MAX_INPUT = 1_000_000_000
POSITIVE = (
    "ordinary_slots", "old_workers", "old_threads", "new_replicas",
    "new_workers", "new_threads", "replica_memory_mib", "worker_peak_rss_mib",
)
NONNEGATIVE = (
    "old_overlap_replicas", "new_extra_replicas", "other_clients",
    "connection_headroom", "replica_overhead_mib", "memory_headroom_mib",
)


def plan(*, ordinary_slots, old_overlap_replicas, old_workers, old_threads,
         new_replicas, new_extra_replicas, new_workers, new_threads,
         other_clients, connection_headroom, replica_memory_mib,
         worker_peak_rss_mib, replica_overhead_mib, memory_headroom_mib):
    inputs = dict(locals())
    for name in (*POSITIVE, *NONNEGATIVE):
        value = inputs[name]
        minimum = 1 if name in POSITIVE else 0
        if type(value) is not int or not minimum <= value <= MAX_INPUT:
            raise ValueError("Invalid capacity input: " + name)

    # Old and new processes can coexist with DIFFERENT worker/thread counts.
    # new_extra_replicas is additional candidate rollout surge, distinct from
    # old_overlap_replicas. Count the maximum simultaneous overlap supplied.
    old_overlap_slots = old_overlap_replicas * old_workers * old_threads
    new_steady_slots = new_replicas * new_workers * new_threads
    new_rollout_replicas = new_replicas + new_extra_replicas
    new_rollout_slots = new_rollout_replicas * new_workers * new_threads
    fixed_slots = other_clients + connection_headroom
    steady_required = new_steady_slots + fixed_slots
    rollout_required = old_overlap_slots + new_rollout_slots + fixed_slots
    remaining = ordinary_slots - rollout_required
    db_fit = remaining >= 0

    # Worker RSS must be measured at the proposed thread count/workload.
    # RSS sums may double-count shared pages. Fixed overhead covers master,
    # runtime sidecars, and other per-replica charges not in worker RSS.
    # The memory reserve is separate from the fixed overhead.
    fixed_mib = replica_overhead_mib + memory_headroom_mib
    worker_mib = new_workers * worker_peak_rss_mib
    required_mib = fixed_mib + worker_mib
    remaining_mib = replica_memory_mib - required_mib
    memory_fit = remaining_mib >= 0

    db_worker_bound = max(0, ordinary_slots - fixed_slots - old_overlap_slots) // (
        new_rollout_replicas * new_threads
    )
    memory_worker_bound = max(0, replica_memory_mib - fixed_mib) // worker_peak_rss_mib
    # This is an upper bound under BOTH arithmetic constraints, not a
    # recommended target. CPU, latency and operational readiness can lower it.
    combined_bound = min(db_worker_bound, memory_worker_bound)
    return {
        "status": "FIT_ASSUMPTIONS_ONLY" if db_fit and memory_fit else "EXCEEDS_ASSUMPTIONS",
        "scope": "offline_direct_sync_capacity_arithmetic",
        "inputs": inputs,
        "database": {
            "old_overlap_app_connections": old_overlap_slots,
            "new_steady_app_connections": new_steady_slots,
            "new_rollout_app_connections": new_rollout_slots,
            "steady_required_ordinary_slots": steady_required,
            "rollout_required_ordinary_slots": rollout_required,
            "rollout_remaining_ordinary_slots": remaining,
            "within_assumed_budget": db_fit,
            "candidate_workers_per_replica_bound": db_worker_bound,
        },
        "candidate_replica_memory": {
            "worker_rss_sum_mib": worker_mib,
            "fixed_overhead_and_reserve_mib": fixed_mib,
            "required_mib": required_mib,
            "remaining_mib": remaining_mib,
            "within_assumed_budget": memory_fit,
            "candidate_workers_per_replica_bound": memory_worker_bound,
        },
        "combined_candidate_worker_bound_per_replica": combined_bound,
        "limiting_arithmetic_constraint": (
            "database" if db_worker_bound < memory_worker_bound else
            "memory" if memory_worker_bound < db_worker_bound else "both"
        ),
        "not_certified": [
            "actual_worker_rss_or_concurrent_database_use", "cpu_and_request_throughput",
            "latency_and_error_rates", "old_replica_memory_or_shared_host_capacity",
            "async_worker_or_pooler_topology", "shared_cache_and_storage_readiness",
            "production_rollout_safety_or_billing",
        ],
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    for name in (*POSITIVE, *NONNEGATIVE):
        parser.add_argument("--" + name.replace("_", "-"), type=int, required=True)
    parser.add_argument("--input-kind", choices=("illustrative", "operator-assumptions"), required=True)
    args = vars(parser.parse_args(argv))
    input_kind = args.pop("input_kind")
    try:
        result = plan(**args)
    except ValueError as error:
        print(str(error), file=sys.stderr)
        return 1
    print(json.dumps({"input_kind": input_kind, **result}, indent=2, allow_nan=False))
    return 0 if result["status"] == "FIT_ASSUMPTIONS_ONLY" else 2


if __name__ == "__main__":
    raise SystemExit(main())
