# Privacy-preserving API security events (local first)

Enable the backend environment setting `KAKSHYA_SECURITY_LOG_ENABLED=1` only
for an authorized test container initially. The logger emits fixed JSON
fields: schema, UTC time, server-defined action, HTTP outcome, method,
and status. It does not consume request or response bodies, cookies, query
strings, IP addresses, resource IDs, user IDs, emails, PINs or tokens.
Ordinary successful polling and file reads do not create events. A 2xx event
describes the response, not an account's existence or confirmed mail delivery.

From the project root, once the disposable test backend is running:

```cmd
docker logs --since 0s --follow YOUR_LOCAL_TEST_BACKEND 2>&1 | python -B -m scripts.security_monitor
```

Use the actual container name, not a production service. The monitor accepts
bounded JSON lines with the known schema, rejects stale and future-dated
records, and counts threshold events in a five-minute arrival window. It
emits aggregate alerts to stdout; the log stream ending returns exit code 2.
Ctrl+C ends the monitor. It does not block traffic, identify perpetrators,
notify remotely, or change accounts. Threshold crossings indicate potential
abuse or outages, not conclusive intrusions. Duplicate/replayed live records
may inflate counts. Clock synchronization and a trusted log source are
required.

The monitor is intentionally in-memory and can miss events during restart,
log rotation, a sink failure, or a disconnected stream. Durable central log
collection, access control, retention, delivery health, independent alerting,
and incident runbooks are separate production requirements. Other server logs
are outside this feature's privacy guarantee. Do not enable production logging
without reviewing actual provider retention, cost, and access controls.
