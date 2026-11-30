# Phase 2.7 — bounded existing-data read acceptance (#249)

Base dcda0493d883007652548647b73ba4a4516214e9; owner reports Phase 2.6 verified. Raw Docker, API benchmark JSON and Phase 2.5 connection JSON not supplied; no new measured latency/cost claims. All Phase 2 implementation slices have been delivered, but runtime acceptance remains open.

New keop_phase2_acceptance command compares actual production helper paths for Phase 2.2 with independent references. Institution room Prefetch moved verbatim to shared factory (institution ID instead of model instance, same predicate). No changes to permission checks, teaching state, storage, schema or queries outside that extraction. No request impersonation, HTTP calls, fixtures, new DB or test runner against persistent data. Command requires confirmed DEBUG loopback PostgreSQL, top-level REPEATABLE READ READ ONLY, 5s statement/1s lock timeout. Verify actual database target (loopback tunnel caveat). Run once in quiet local activity, not polling. Errors emit no raw SQL or record details.

Sample at most first 3 active institutions by internal ID, latest 20 memories and first 20 active classes each. Skip a memory cohort if sum of distinct valid resource IDs per memory exceeds 2000, never truncate its authorization checks. Count only SQL execute calls inside compared projections, excluding initial cohort SELECTs and transaction setup. Compare batch resource provenance (SQL predicate) and metadata with independent per-memory resource selection + Python provenance predicate and independent visible-trace reference; compare actual shared enabled-room prefetch against per-class reverse association selection. Count mismatches and query-budget violations (expected ceil(unique valid IDs / 1000) for lesson batch, exactly one prefetch per nonempty room cohort). Existing-data samples may not contain adversarial relationships or nonempty histories/rooms; PASS only when both positive paths exercised, zero mismatches, complete sampled coverage, expected batch SQL counts; INCONCLUSIVE exits nonzero rather than false pass. No IDs, titles, names, raw plans, SQL, ink or per-institution results emitted. This is not end-to-end endpoint query counts, auth tests, real latency or full replay parity; reference checks reuse summary rendering and provenance policy deliberately. Existing DB-backed regressions remain required; no automatic repairs if report fails.

From the intended local checkout (CMD):

    python backend\manage.py migrate --check
    echo %ERRORLEVEL%
    python backend\manage.py keop_phase2_acceptance --confirm-local
    echo %ERRORLEVEL%

Stop if migration check nonzero. Share aggregate report only. Six standalone helper tests added; expected 49 standalone Python/604 frontend. Also the existing telemetry tests in classrooms.test_api_timing are all SimpleTestCase with no DB access; can run that narrow suite separately after Docker (no test DB required, do not broaden to APITestCase):

    python backend\manage.py test classrooms.test_api_timing --noinput

No raw benchmark supplied; do not declare Phase 2 performance acceptance complete until matched observations, isolated DB regressions and authorized manual browser/physical checks. Release HOLD. Phase 3 runtime review can proceed on branch while those gates remain tracked, but do not merge or deploy.
