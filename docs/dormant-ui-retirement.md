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
