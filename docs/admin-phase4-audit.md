# Phase 4 cleanup and admin verification (#150, #153)

## Legacy UI: verify runtime reachability before deletion
Main's active router is `src/App.jsx`. Its active pages are `WorkspaceHome`, `UnifiedClassesPage`, `RetiredAssignmentsPage` and `SharedMaterialsPage` (alongside live/class/admin routes).

Candidate historical page modules still on main:
- `src/pages/TeacherHome.jsx` (old teacher landing view)
- `src/pages/ClassesPage.jsx` (old teacher class list)
- `src/pages/StudentHome.jsx` (old student landing view)
- `src/pages/ClassAssignmentsPage.jsx`, `StudentAssignmentsPage.jsx`, `StudentAssignmentSubmissionPage.jsx`, `StudentDownloadsPage.jsx`
- `src/components/AppShell.jsx`, `StudentShell.jsx` (old app shells)

**Do not delete by route-table analysis alone.** Check transitive imports, story/test usage, old CSS and shared data/utility dependencies first. Some data helpers and compatibility routes remain active. #150 was marked completed externally but no demonstrated complete import audit is recorded here. The candidate files remain deliberately unchanged in this batch until a safe dependency audit can be run locally.

## Admin authorization and UX acceptance
Test all nine staff screens on 390px, 768px and desktop, 200% zoom, keyboard and screen reader. Check disabled controls under pending requests and failure, and verify backend audit records rather than relying on UI success.

- Subscriptions: creating plans, pausing/canceling/re-activating, seat count decreases and teacher removal must require explicit confirmation and display real server results.
- Accounts: disable login, disable teaching, and temporary-password reset; confirm sessions and permissions genuinely change.
- Classes: suspend/archive vs restore, including live session interruption and mandatory reason.
- Teaching applications: approve/decline then retry under server error.
- Support: resolving with a genuine resolution note; verify user-visible status.
- Read-only staff views: overview, directory, audit, subscriptions, support and teaching requests need reliable empty/error/loading feedback.
- Sign in as a **non-staff** second account: deny all /admin URLs and /api/admin endpoints, including POST/PATCH/DELETE; direct URL and API checks must return 403 or 404 as appropriate.
- Audit should preserve underlying Django event records, actor, timestamp and before/after state.
