# Kakshya staging candidate and rollback drill

Status: preparation only. No environment, deployment trigger, school network, backup schedule or alert destination is activated by this document. Use only synthetic records. Keep the existing release serving until the drill is complete and a rollout has been separately approved.

## Review scope

This single candidate is based on main `f2c930738622fd6cdf70fd6907dc43ea79a7199b`. Review the combined diff once. Do not land the component PRs on top of this snapshot. If main changes, recompute the diff and rerun all checks.

| Source | Included scope |
| --- | --- |
| [#392](https://github.com/yogesh0224/Kakshya/pull/392) at `24d8fb173043dfa865a719829add13503306ee02` | PostgreSQL 18 backend and paired restore checks |
| [#393](https://github.com/yogesh0224/Kakshya/pull/393) at `48fed9c9a9de8cd94cb6e3c8615c47aaeae1ab51` | Offline encrypted recovery rehearsal |
| [#394](https://github.com/yogesh0224/Kakshya/pull/394) at `afb65838cb48db0b5f673becc109ef8c105bfd1f` | Monitoring probes and alert rule tests |
| [#395](https://github.com/yogesh0224/Kakshya/pull/395) at `1b5b1b9012ab6062062faea91360ca05e18aa0c6` | Release compatibility checks, extended here with image and reverse-read tests |
| [#396](https://github.com/yogesh0224/Kakshya/pull/396) at `7e07805ca8dabba72f1c6ffc0f03eeeb29833496` | Optional school login accounting and the Pages login POST size limit |
| [#403](https://github.com/yogesh0224/Kakshya/pull/403) at `1ea92b7ae6972be33437e3d5b5a223a96bc9614c` | Includes #397 and #399 changes plus the evolved #400–402 classroom and outage tests |

Two files require combined edits. Backend CI must run backup tests and kakshya.test_availability. Django settings must retain both the school login policy and the live polling limiter. No migrations are introduced. #398 changes eligibility, storage and retention and is excluded. Earlier product and UX drafts are also out of scope.

## Before any hosted change

1. Record a named operator and rollback owner. Record the exact candidate commit, merge result tested, previous deployed backend image digest and source SHA, previous Pages deployment ID, configuration version, migration state, and recovery pair ID. Use references only. Keep secrets in the environment's secret store. If the deployment baseline differs from CI's base, repeat the compatibility drill against the deployed revision before promotion.
2. Confirm the combined commit passed backend, frontend, browser, school accounting, monitoring, encrypted recovery, worker comparison, profiling, stability, image, upgrade and release verdict checks. Treat missing, cancelled and stale results as a hold. The verdict alone does not aggregate all these jobs.
3. Prepare separate staging services with dedicated PostgreSQL, Redis, private media, synthetic accounts and a mail sink. No production databases, buckets, keys, cookies, webhooks, or credentials. Keep deployments manual and restrict staging access. Verify a staging backup and media restore in a third disposable location. See [encrypted recovery](ENCRYPTED_RECOVERY.md).
4. For the Pages preview set API_ORIGIN only to the isolated staging API. Leave VITE_API_URL unset. Restrict allowed hosts and trusted HTTPS origins to staging. Use separate session, edge and PIN secrets. Leave KAKSHYA_SCHOOL_LOGIN_IPS empty and KAKSHYA_ACTIVE_POLL_SLOTS at 0. The proxy's 16 KiB login POST limit applies even with the school policy off. See [school sign-in](SCHOOL_LOGIN_PILOT.md).
5. Build from the reviewed commit using docker/backend.Dockerfile with CANDIDATE_SHA set to that commit. Verify the image revision label. The repository entrypoint enforces one synchronous worker with one thread. The two-process classroom rehearsal uses two threads per process through a different driver. Do not assume the packaged image has that capacity or change its worker count without a separate staging test. Record actual worker settings and database headroom.

## Staging sequence after approval

1. Bring up the known previous release on synthetic fixtures. Confirm a teacher can save a lesson and a student can replay it. Record baseline error rate, latency, memory and database connection counts. Keep previous artifacts available.
2. Review the migration plan using [release safety](RELEASE_SAFETY.md). Hold for any unexpected schema change. Apply reviewed migrations only on the isolated database. Run the candidate backend with the existing entrypoint. Verify /healthz and an authenticated database read. A liveness response alone is insufficient.
3. Switch only the staging Pages preview. Verify login, logout, private file and preview access, and denial for an unrelated account. Save in two classrooms, verify both revisions and the student's visible stage, turn off following, end both lessons and reopen the saved ink. Verify the previous lesson remains intact. Check oversized login rejection using synthetic data. Exercise alerts only with a staging receiver as described in [monitoring](MONITORING.md).
4. Run the rollback drill below even if the smoke checks pass. Demonstrate separately that failed checks, cancelled jobs and disallowed migrations do not change the serving staging revision. Record deployment IDs, results, timings and evidence links before deciding whether to proceed. Do not run the CI load or connection-exhaustion scripts against a hosted service.

## Stop and roll back

Stop for incorrect access, missing ink or media, revision conflicts that lose writes, failed health or authenticated checks, connection exhaustion, sustained error increases, or an unverified recovery pair. Pause new staging writes and preserve evidence without copying sensitive request contents. Compare the current schema and newly written data with the rollback version.

- If compatible, restore the previous Pages deployment and pinned backend artifact with their matching settings. Keep the upgraded database and media in place. Verify both the pre-upgrade and candidate-created lessons, resources, outsider denial and a fresh save. Check logs, latency, memory and database connections against baseline. Record the actual recovery duration.
- If incompatible or uncertain, keep writes paused. Restore the verified pair into separate isolated storage, reconcile later writes and validate before switching. Never reverse migrations automatically or overwrite the only database or media copy. Escalate to the rollback owner if data or access differs.
- Reopen staging only after the checks pass. Keep production unchanged. A hosted staging pass still requires a separate production decision.
