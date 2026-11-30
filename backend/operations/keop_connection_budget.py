"""Read-only PostgreSQL connection inventory and explicit capacity scenarios.

No Django import, database identity, session text or server setting changes.
"""
CONNECTION_SQL = """
SELECT current_setting('max_connections')::integer,
       current_setting('superuser_reserved_connections')::integer,
       COALESCE(current_setting('reserved_connections', true), '0')::integer,
       COUNT(*) FILTER (WHERE backend_type = 'client backend'),
       COUNT(*) FILTER (WHERE backend_type = 'client backend'
                        AND datname = current_database()),
       COUNT(*) FILTER (WHERE backend_type = 'client backend' AND state = 'active'),
       COUNT(*) FILTER (WHERE backend_type = 'client backend' AND state = 'idle'),
       COUNT(*) FILTER (WHERE backend_type = 'client backend'
                        AND state IN ('idle in transaction', 'idle in transaction (aborted)')),
       COUNT(*) FILTER (WHERE backend_type = 'client backend' AND state IS NULL),
       COUNT(*) FILTER (WHERE backend_type = 'client backend'
                        AND state IS NOT NULL AND state NOT IN
                        ('active', 'idle', 'idle in transaction', 'idle in transaction (aborted)'))
FROM pg_stat_activity
"""


def nonnegative(value, name):
    if type(value) is not int or value < 0:
        raise ValueError(f"{name} must be a nonnegative integer.")
    return value


def collect(cursor):
    """Aggregate client-backend observations; unknown states stay unknown."""
    cursor.execute(CONNECTION_SQL)
    row = cursor.fetchone()
    if row is None or len(row) != 10:
        raise ValueError("Connection statistics unavailable.")
    ceiling, superuser, reserved, clients, local, active, idle, idle_tx, unknown, other = (
        nonnegative(value, "connection statistic") for value in row
    )
    if ceiling < 1 or superuser + reserved > ceiling or local > clients:
        raise ValueError("Inconsistent connection statistics.")
    if active + idle + idle_tx + unknown + other != clients:
        raise ValueError("Inconsistent connection state counts.")
    ordinary = ceiling - superuser - reserved
    return {
        "cluster_max_connections": ceiling,
        "superuser_reserved_connections": superuser,
        "additional_reserved_connections": reserved,
        "ordinary_connection_ceiling": ordinary,
        "observed_cluster_client_backends": clients,
        "observed_current_database_client_backends": local,
        # Conservative: observed clients may already occupy reserved slots.
        "conservative_ordinary_headroom": max(0, ordinary - clients),
        "client_states": {
            "active": active, "idle": idle, "idle_in_transaction": idle_tx,
            "unknown": unknown, "other": other,
        },
    }


def scenario(ordinary_ceiling, *, replicas, workers, threads,
             rollout_extra_replicas, other_clients, safety_headroom):
    """Conservative direct synchronous DB connection budget, not a load test.

    other_clients is the owner's estimated maximum simultaneous non-app
    connections (jobs, admin, monitoring, other services). It is not derived
    from the current observed cluster count to avoid double-counting app
    clients. Safety headroom is additional to PostgreSQL reserved slots.
    """
    nonnegative(ordinary_ceiling, "ordinary ceiling")
    values = {
        "replicas": replicas, "workers_per_replica": workers,
        "threads_per_worker": threads, "rollout_extra_replicas": rollout_extra_replicas,
        "other_clients": other_clients, "safety_headroom": safety_headroom,
    }
    for name, value in values.items():
        nonnegative(value, name)
    if min(replicas, workers, threads) < 1:
        raise ValueError("Replicas, workers and threads must be positive.")
    steady = replicas * workers * threads
    rollout = (replicas + rollout_extra_replicas) * workers * threads
    required = rollout + other_clients + safety_headroom
    return {
        **values,
        "model": "direct_sync_one_database_connection_per_worker_thread",
        "steady_app_connections": steady,
        "rollout_app_connections": rollout,
        "required_ordinary_slots": required,
        "remaining_ordinary_slots": ordinary_ceiling - required,
        "within_assumed_budget": required <= ordinary_ceiling,
    }
