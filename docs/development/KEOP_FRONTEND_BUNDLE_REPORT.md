# KEOP — frontend startup and route bundle accounting

2026-11-29 | #252 / #250

The original owner Vite baseline reported the main JS chunk at 453.92 kB
(131.48 kB gzip); this was one chunk, not the transitive initial graph.
Most routes already split. UnifiedClassesPage was still an eager import.
Make it lazy inside the existing authenticated route and Suspense boundary.
Keep public landing, auth pages and WorkspaceHome eager to avoid adding a
new dashboard load round-trip at login. No change to permissions, directory
refresh, navigation paths, storage or API requests. First visit to /classes
now needs its route chunk; slow-network and refresh behavior need browser
acceptance. Shared dependencies may remain in the initial graph, so actual
reduction is unmeasured. Do not remove dependencies just because they are
large (PDF.js and QR are active core functions).

Run in the existing CMD checkout:

    python scripts\no_db_verify.py
    npm run check
    npm run build:report

The last command is an optional fresh Vite build with --manifest followed
by the standalone report. Ordinary npm run build is unchanged apart from
the route split. Report counts unique files reachable through static
imports; dynamic edges are excluded from startup. Report cold static
closure and incremental bytes beyond entry for each dynamic entry (not
a complete navigation trace). Gzip level 9 estimates are not wire bytes.
Referenced assets are separate because fonts/images/worker fetches depend
on usage; files not represented in the manifest may be excluded. CSS
and JS are reported separately; no HTML/HTTP header/parse-time/RSS claim.
Manifest is emitted into dist/.vite only for the optional report build;
normal deployment should use its existing ordinary build process.
No hard numeric budget until comparable build baseline exists.
Three Node tests cover graph accounting, malformed graph and route guard.
No new DB/worktree/branch/migration/deployment.

All experimental server/client optimizations remain disabled. Infrastructure
owner verification recorded, numeric output not supplied. Remaining
acceptance requires real measurements, exact replay, recovery, permissions,
concurrency and a deliberate keep/remove decision per experiment.
