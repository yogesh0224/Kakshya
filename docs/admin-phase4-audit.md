# Phase 4 cleanup and admin verification (#150, #153)

## Legacy UI: audited and retired in the next batch
The active router is `src/App.jsx`. Current entry points use `WorkspaceHome`, `UnifiedClassesPage`, `RetiredAssignmentsPage` and `SharedMaterialsPage` (alongside class/live/staff-console-9f3c2a71 routes).

PR #186 removes nine unrouted, demo-era modules after the import and route audit in `docs/dormant-ui-retirement.md`. This does **not** remove historical URLs or active shared data helpers:
- Teacher/student home and old classes screens are superseded by current workspace/class views.
- Old assignments screens remain represented by `RetiredAssignmentsPage` for bookmarked URLs.
- Old download routing continues to redirect to `/materials`.
- Old `AppShell`/`StudentShell` are replaced by `WorkspaceShell`.

Frontend integrity and real-browser smoke must pass on the final combined branch. Do not close or claim full acceptance until authenticated and anonymous compatibility links and the mobile routes are checked locally.

## Admin authorization and UX acceptance
Test all nine staff screens on 390px, 768px and desktop, 200% zoom, keyboard and screen reader. Check disabled controls under pending requests and failure, and verify backend audit records rather than relying on UI success.

- Subscriptions: creating plans, pausing/canceling/re-activating, seat count decreases and teacher removal must require explicit confirmation and display real server results.
- Accounts: disable login, disable teaching, and temporary-password reset; confirm sessions and permissions genuinely change.
- Classes: suspend/archive vs restore, including live session interruption and mandatory reason.
- Teaching applications: approve/decline then retry under server error.
- Support: resolving with a genuine resolution note; verify user-visible status.
- Read-only staff views: overview, directory, audit, subscriptions, support and teaching requests need reliable empty/error/loading feedback.
- Sign in as a **non-staff** second account: deny all /staff-console-9f3c2a71 URLs and /api/admin endpoints, including POST/PATCH/DELETE; direct URL and API checks must return 403 or 404 as appropriate.
- Audit should preserve underlying Django event records, actor, timestamp and before/after state.
