# KEOP — legacy reference triage

Master tracker #252; related #237 (disconnected search), #249, #250, #305.
This is a read-only candidate inventory, not permission to delete code.

## Owner-reported baseline (Windows CMD, 2026-11-28)

Commit 60a8ffafa7e8bb2a8a6432f2e2c1a76ed40cebeb:
683 tracked files / 5,695,314 tracked blob bytes; 3/3 inventory tests,
527 source files static verifier PASS; 555/555 frontend tests; Vite 6.4.4
production build PASS (18.39s). The working tree had an unrelated
modified scripts/release_acceptance.cmd and untracked files/backups.
These checks do not establish a clean checkout, Django runtime, live browser,
database concurrency or actual hosting costs. No new database/worktree.

Individual uncompressed build assets: main index JS 453.92 kB
(gzip 131.48 kB), InstitutionPage 195.44 kB (gzip 49.82 kB),
LiveTeachingPage 116.63 kB (gzip 33.84 kB), pdfCanvasRenderer
365.92 kB, PDF worker 1,375.84 kB. Lazy chunks do not necessarily load
together. Do not remove PDF.js or language glyphs based only on build size.

## Run from existing checkout

```bat
git rev-parse HEAD
python scripts\keop_references.py
python -m unittest discover -s tests -p test_keop_references.py -v
python scripts\no_db_verify.py
npm run check
```

The script reads the exact committed HEAD via Git, then runs a fixed-string
basename search across tracked text for each selected candidate. It returns
only filenames, groups and counts, not source text or untracked data.
It never writes application files, creates a database or starts a server.
A zero application-reference count is a triage signal only: inspect import
aliases, re-export chains, dynamic imports, server/external callers, routes,
fixtures, compatibility and local recovery before any deletion.

## Candidate decisions pending source evidence

- GlobalSearchDialog: #237 identifies disconnected search; prefer retiring
  if the current dependency inventory confirms no supported entry point.
- Legacy subscriptions: current protected route exists; compare functionality
  with redesigned page and audit staff usage before retiring.
- RetiredAssignmentsPage: keep safe old URL explanation; audit assignment
  fixtures/adapters separately.
- Browser-local helpers: distinguish valid drafts, offline, preferences and
  account-scoped caches from replaced demo behavior. Keep localization and
  historical lesson recovery. No blanket deletion.
- Live audio: in-person-only preflight does not itself prove all historical
  online/hybrid synchronization code can be removed. Audit direct routes,
  legacy sessions and tests; preserve saved mode metadata.

## Acceptance

Record exact head, test results and candidate output in #252. Review each
candidate individually and classify as active, compatibility, retirement
candidate or unresolved. Subsequent removal must be a separate reviewable
change with regression evidence. No product runtime or billing improvement
is claimed for this inventory.
