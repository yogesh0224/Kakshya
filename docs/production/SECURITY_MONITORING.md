# API security monitoring

Django emits one-line JSON to stderr under the kakshya.security.v1 schema.
Rebuild and run the backend with the updated source. The local monitor
runs on the Windows host from the repository root with Python 3.

In Command Prompt, replace BACKEND_CONTAINER with the Django container name
from docker ps. The PostgreSQL container does not emit application events.

    docker ps
    docker logs --tail 0 --follow BACKEND_CONTAINER 2>&1 | python -u scripts/security_monitor.py

Use an unprefixed live stream. Do not add timestamps or replay archived logs.
The monitor uses arrival time, stores only bounded queues in memory, and
prints alerts to the console. It stops with the pipe. Restart it after
replacing a container. There is no background service, delivery guarantee,
email notification or external log forwarding. Silence can mean missing logs.
Configure rotation and access restrictions for Docker logs separately.

## Interpretation

Each event contains UTC time, a fixed action and outcome, method, HTTP status
and schema. Successful routine reads are omitted. A 2xx accepted event
describes the API response only. A generic password reset response does not
confirm the account exists or that mail arrived. An expired event carries
the status of the enclosing request, which may itself succeed after expiry.
Denials include CSRF and permission errors. Server errors cover API response
statuses, excluding failures after streaming starts and upstream proxy errors.

Five-minute starting thresholds per input stream, across all accounts:

- 10 rejected sign-ins or 10 rejected board operations, counted separately.
- 5 upload rejections, 5 rate limits or 5 server errors, counted separately.
- 30 other 401/403 denials.

Each record counts toward at most one category. Rate limits and server errors
take precedence. Alerts repeat at most once per category per five minutes.
Thresholds are operational defaults. Tune them for class changes and school
size. Investigate clustered events against deployment times and existing
authorized classroom and admin audit records before taking action. No
automatic blocking occurs. The feed cannot attribute activity to a person.

The dedicated event stream excludes raw paths, query strings, identifiers,
headers, cookies, bodies and filenames. Other container logs have separate
policies and may contain sensitive data. Keep raw logs private.
