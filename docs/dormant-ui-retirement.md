# Demo-era UI retirement audit (#150)

The active `src/App.jsx` route map uses `WorkspaceHome`, `UnifiedClassesPage`, `StudentClassesPage`, modern class/stage pages and `WorkspaceShell`. TeacherHome, StudentHome, ClassesPage, early assignment/download screens and their AppShell/StudentShell dependencies had no imports from active routed pages or current UI components when audited. All nine dormant modules are removed together.

## Removed
| Previously dormant | Replacement or current user flow |
| --- | --- |
| `src/pages/TeacherHome.jsx` | `src/pages/WorkspaceHome.jsx` |
| `src/pages/StudentHome.jsx` | `src/pages/WorkspaceHome.jsx`, `src/pages/StudentClassPage.jsx`, `src/pages/ClassNotebookPage.jsx` |
| `src/pages/ClassesPage.jsx` | `src/pages/UnifiedClassesPage.jsx` |
| `src/pages/ClassAssignmentsPage.jsx` | `src/pages/RetiredAssignmentsPage.jsx` |
| `src/pages/StudentAssignmentsPage.jsx` | `src/pages/RetiredAssignmentsPage.jsx` |
| `src/pages/StudentAssignmentSubmissionPage.jsx` | `src/pages/RetiredAssignmentsPage.jsx` |
| `src/pages/StudentDownloadsPage.jsx` | `src/pages/SharedMaterialsPage.jsx` and `/student/downloads` redirect |
| `src/components/AppShell.jsx` | `src/components/WorkspaceShell.jsx` |
| `src/components/StudentShell.jsx` | `src/components/WorkspaceShell.jsx` |

## Intentionally preserved

- `RetiredAssignmentsPage.jsx` is **active** as a safe explanation page for old assignment URLs. Do not restore unimplemented submission actions.
- Historical local data/helpers and data migrations are not blindly removed by this UI-only cleanup.
- `/student/downloads` remains an authenticated redirect to `/materials`.
- Class Memory playback and student resume remain in active classroom/notebook components.

## Acceptance

Run `npm run check` and `python backend/manage.py test`. Then verify actual teacher/student home, classes, notebook, student materials, and old bookmarked assignment/download URLs. Test signed-in/signed-out, mobile keyboard, responsive 390/768/1440, 200% zoom and server 403/500. Do not declare #150 done solely on a successful build.

**Issue #150 was already marked closed before this removal.** Validate this retirement PR before treating its definition of done as satisfied.

## KEOP follow-up — disconnected global search (#237, #252)

Remove `src/components/GlobalSearchDialog.jsx` rather than reconnect its demo/local search to the authenticated workspace. At the inspected baseline, App.jsx and WorkspaceShell.jsx do not import or mount it. Its own code builds results from fixture and local adapters rather than an authoritative account-scoped server search. The older assignment regression directly read the retired source; its obsolete dialog-only assertions are replaced by a separate absence/reference regression scanning frontend sources. The old assignment and download route assertions remain.

Keep existing scoped search in UnifiedClassesPage, SharedMaterialsPage and LibraryPage. Keep RetiredAssignmentsPage, local recovery and offline adapters, historical data, and database migrations. No new search feature, database operation or API change is included. Code search was incomplete for this private repository; the new source scan and Vite build must pass locally before declaring removal verified. A previously unmounted component is primarily a maintenance cleanup, not a demonstrated bundle or cloud-cost saving.

Owner acceptance (existing checkout only): run `python scripts\\keop_references.py`, `python scripts\\no_db_verify.py` and `npm run check`; manually verify scoped searches and authenticated old assignment links. No new worktree, database, migrations or Django test execution under the current owner constraint.

## KEOP follow-up — retired local assignments implementation (#252)

Remove the paired modules `src/lib/localAssignments.js` and `src/data/assignmentData.js` (5,530 tracked source bytes). They implement demo assignment fixtures and browser-local assignment creation/submission state, not server-backed assignments. Their route screens were retired in #150; the retained compatibility page provides truthful alternatives. The inspected active route/shell, class, library, notification, auth, membership and lesson recovery files had no references to the module or exported helpers. GitHub search is not authoritative for the private repo: the expanded recursive frontend regression and full build must pass in the owner's checkout before accepting this removal.

Preserve the old assignment routes, downloads redirect, active student study data, account-specific drafts/recovery, and all existing browser storage. In particular, do not clear the legacy assignment/submission localStorage keys: code retirement is not data deletion. No backend, schema, API, deployment or runtime configuration changes. No cost reduction is claimed for previously unmounted modules. Owner reported the preceding global search change worked; exact test log not supplied. Verify this slice with the no-DB static checker, KEOP standalone tests and `npm run check`, then manually verify old bookmarked assignment URLs and normal class/material navigation.
