# Release rehearsal and activation

This workflow has read-only GitHub permissions. It neither deploys nor changes Railway settings. Until branch rules and deployment triggers enforce checks, the workflow only reports results.

## What is tested

Pull requests compare the GitHub merge candidate with the base SHA. Main pushes compare against the preceding main SHA. Both use a disposable PostgreSQL 18 service, separate Python environments and synthetic local files. Never substitute production database credentials.

1. Validate migration history and install the production dependencies of each revision with its own constraints.
2. Run deployment checks and collect static files with synthetic HTTPS settings.
3. Use the previous app to create a classroom, resources, saved handwriting and membership fixtures.
4. Review the candidate migration plan before applying it. Block changed or deleted existing migration files, reverse operations, raw SQL, data transformations and unrecognized operations. Only model creation and simple nullable field additions pass automatically. A block calls for a reviewed compatibility plan. Do not disable the check to ship a destructive change.
5. Check for pending migrations and missing schema elements. Replay the lesson under both revisions against the upgraded schema. The existing schema command always reports an overall release HOLD because schema presence alone cannot approve deployment. Its exit status checks schema presence.

After testing the candidate, CI rejects a simulated column removal and applies a synthetic nullable field to the populated lesson table. Both versions replay the lesson again. This last field exists only in the disposable job database.

A separate fresh disposable database also receives a new lesson from the candidate. Both the previous and candidate apps verify that lesson, its media and outsider denial. The fixture tests selected reads and session writes. It cannot prove compatibility for every write, production data size, DDL lock time or provider configuration. Previous main may differ from the running version after skipped releases. Compare the deployed SHA before rollout and rehearse from the actual deployed version in staging if it differs.

## Required checks

On a PR the release-verdict job requires the offline staging-image build and the upgrade and rollback rehearsal. Require build, test, browser-smoke, staging-image, upgrade-rehearsal and release-verdict independently on main. Verify actual check names in GitHub before enforcing. Require PRs and current checks, and review workflow changes separately.

On main pushes release-verdict also waits for the three existing push workflows and their named jobs on the same commit. It rejects failed, cancelled, skipped or missing results and superseded commits. If CI infrastructure fails, fix the failing run first and rerun the verdict on the current commit. Renaming a required job or workflow requires updating scripts/release_safety.py.

## Activation is a separate operation

- Confirm a restorable database and media pair, staging parity and a rollback owner before enabling automatic rollout.
- Configure Railway Wait for CI and verify it on a staging project. Railway may ignore a cancelled workflow when another passed. For strict enforcement disable independent autodeploys and allow only a release process that requires a successful verdict on the exact revision. Apply the same policy to the frontend provider.
- Keep migrations as a required pre-deploy step. Confirm the deployment health endpoint works and test a real synthetic classroom flow after rollout.
- In staging demonstrate that a broken build, a cancelled test and a disallowed migration leave the previous deployment serving. Check provider logs and the deployed SHA.
- If a release fails, stop rollout. Revert application code only after confirming compatibility with the current schema and new writes. Do not automatically reverse migrations or restore over production.

References: [Railway deployment checks](https://docs.railway.com/deployments/github-autodeploys#wait-for-ci) and [GitHub workflow events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows).
