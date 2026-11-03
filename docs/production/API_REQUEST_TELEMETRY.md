# Phase 4 pilot API timing: request latency and 5xx visibility

**Status:** Opt-in instrumentation, not production SLO validation. No schema or migration changes.

This captures a small, consistent event for completed Django API requests, including
early permission/CSRF rejections and unexpected server errors. Only the URL pattern
(template), HTTP method, status code and elapsed server milliseconds are emitted.
Actual URLs, query strings, class/user IDs, IP addresses, request/response bodies,
cookies and authorization headers are intentionally excluded.

## Enable on a test or pilot deployment

In backend/.env, add:

~~~env
KAKSHYA_API_TIMING_LOG=1
~~~

Restart Django and exercise a classroom route. An example log event is:

~~~text
2026-11-03 10:00:00,000 INFO kakshya_api_request {"duration_ms":8.74,"event":"api_request","method":"GET","route":"/api/classes/<uuid:class_id>/","status":200}
~~~

The log is written to the backend process's standard error via the
kakshya.api_timing logger; capture it with your existing process supervisor.
It is OFF by default to avoid unreviewed production log-volume growth. Disable
by removing the setting or setting it to 0, then restart. Configure log retention
and application-level access restrictions before enabling on real user traffic.

From the backend directory, analyze a **bounded** set of saved backend log lines:

~~~sh
python -m kakshya.api_timing_summary --min-samples 20 < /path/to/backend.log
~~~

The report groups requests by method and URL **template** (never concrete IDs)
and shows request count, 5xx percentage, p50/p95/p99 server-side elapsed time.
It intentionally prints '-' for percentiles with fewer than 20 samples.
Percentiles use a nearest-rank estimator; this is an observation tool, not an SLA.
Select a known, fixed observation window before comparing runs.

## Limits / follow-up work

- The clock measures Django middleware request handling. It excludes transfer
  time for streaming file responses and browser PDF rendering, and is **not**
  full client-visible network p95/p99. The logger is intentionally outside
  the authentication, CSRF and password-change middleware.
- In a multi-worker deployment, collect stderr centrally; a single worker's
  log is incomplete. Use bounded retention, access-controlled dashboards and
  request-rate/worker/database monitoring before setting production alerts.
- For load tests, cover login, class list, live teaching, document preview,
  downloads and saved lesson detail separately. Compare HTTP status rates and
  p95/p99 for identical request mixes; do not call synthetic CI timings
  production results.
- URL patterns are developer-authored and stable. Unknown API paths are labeled
  <unmatched> rather than recording a potentially sensitive caller path.
- Logging is non-invasive: no new endpoint, authentication bypass, database
  read/write, Redis dependency, or migration. Keep real account data and
  historical Class Memory untouched.

Tracked in engineering phase issue #251. Private main protection and review
gate #255 remains unresolved regardless of timing results.
