# KEOP isolated runtime acceptance — authorized CI run

Owner explicitly approved temporary PostgreSQL and Redis on GitHub-hosted
runners after final source/frontend acceptance. No persistent owner database,
external storage credentials, main push, PR, deployment or worktree.
Application candidate pinned in all jobs:
`d6a578644ec8f5fe98c4355dc520ce6fbaddb9d1`.

This branch-only workflow is derived from the existing Backend CI, Real
Browser Smoke and Frontend CI jobs. Only a push changing the acceptance
workflow on engineering/keop-baseline triggers it. Existing required checks
are unchanged; do not merge this pinned one-off workflow into main as a
substitute for normal release gates. Checkout credentials are not retained.
No production secrets, deployment environments or self-hosted runners are
used. PostgreSQL and Redis service containers are ephemeral, and both
backend/browser jobs use separate loopback PostgreSQL instances. The backend
suite keeps local memory cache by default, with disposable Redis for the
existing independent-worker throttle smoke. Backup/restore runs only
inside the disposable backend job. SQLite smoke creates a runner-local
temporary file. Frontend job reports the manifest closure and signed-token
benchmark. CI minutes and artifact retention consume account resources;
no permanent hosted service is provisioned.

A run triggered by the workflow commit checks the earlier pinned application
SHA, not its own commit SHA. Inspect actual job outcomes, failure logs and
artifacts; successful CI is not device-specific, production performance,
full Redis failure-path, or production backup/restore acceptance. Release
remains HOLD until reviewed results and explicit owner release approval.
If a job fails, fix the actual root cause and rerun against a newly reviewed
candidate rather than weaken tests. Retire the one-off workflow before
main consolidation or update it deliberately for a new candidate.
