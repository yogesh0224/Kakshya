# Kakshya product-wide screen and component audit
**Date:** 20 November 2026  
**Branch:** `audit/product-wide-screen-declutter-20261120` (forked from draft institutional onboarding branch `feat/institution-onboarding-approval-20261118`)  
**Status:** source-level assessment and a reversible first cleanup pass; **not merged, not deployed**.

## What was actually reviewed

- **43/43** `src/pages/*.jsx` page modules: reviewed route mapping from `src/App.jsx`, source headings, interactive controls, empty/loading/error surfaces, and high-level navigation.
- **47/47** `src/components/*.jsx` shared components: reviewed source footprints, action density, nested details, role-sensitive links, and obvious duplicate/legacy presentation patterns.
- Shared workspace/admin shells, Class Memory, library and resource paths, student and teacher homes, academic coordinator classroom management, institution owner workflows, staff console, teaching requests, auth, and live teaching were included.
- The **84 `src/lib` JS modules**, **7 `src/data` modules**, and Django APIs were **not line-by-line audited or proven dead**. Only dependencies and permission-sensitive boundaries relevant to touched screens were reviewed. This means no claim of exhaustive behavioral verification or unused-code proof.
- GitHub source scan is not a substitute for in-browser checks at 100%/125%/150% zoom, 375/768/1366/1600px, keyboard, screen reader, real content, and failure cases.

## Findings by real user job

| Surface / job | Evidence from source | Decision |
|---|---|---|
| **Home: continue work** | `WorkspaceHome` displayed a Materials panel even with no shared materials. It already links to the full `/materials` destination elsewhere. | Hide **only the empty preview**. Preserve materials routes, classroom directory errors and saved lesson hydration. |
| **Student: review class** | `StudentClassPage` displayed a second blank materials card even though **All materials** is already in class navigation. | Hide preview when no files are loaded, retaining loading state, error alert and deep links. |
| **Teacher: start or revisit** | `ClassOverviewPage` used a prominent latest-saved-lesson hero **and** a recent-lesson card; on empty classes it repeated the lack of lessons. | Focus hero on **Prepare to teach** + **Past lessons**. Show one verified history card only when it contains lessons or has loading/error information. |
| **Staff: daily exceptions** | `AdminOverviewPage` displayed ten metrics before any actionable task, even when inactive. | Surface **pending teaching requests, open support cases, institutions and live sessions**; move other six preserved counters under an accessible details disclosure; hide completely empty live and recent-class sections. |
| **Teacher: library** | `LibraryPage` showed storage statistics, search/filter controls with zero files, and two upload buttons. | Keep a one-line storage disclosure, show filters only when there are resources, and keep **one primary upload action**. Resource upload/share/delete paths are unchanged. |
| **Institution owner** | Leadership dashboard previously duplicated navigation, subscription commentary and empty saved lesson cards. | Earlier draft PR #323 already simplified this; do not add another competing owner dashboard. |
| **Institution coordinator** | `InstitutionClassroomAccess` spans 1000+ lines with Today, room, timetable, QR/PIN, and advanced flows. | **No deletion yet:** pairing, delegation, and timetables may affect real classes. Conduct task-based browser review first. |
| **Institution teacher** | `InstitutionTeacherWorkspacePage` has both PIN and QR workflows, assigned classes, teaching windows and recovery on its home. | High visual complexity, but PIN/board/recovery are consequential. Next pass should reorder by daily task after testing both QR and manual-code paths. |
| **Students: Class Memory** | `StudentStudyWorkspace` already has focus controls and deliberate lesson/material navigation. | Keep; verify real-device behavior rather than removing memory affordances. |
| **Teachers: Class Memory** | `ClassMemoryPage` places lesson bookmarks and cross-class reuse in optional disclosures, and `ClassNotebookPage` is a separate session index. | Keep; these are not proven duplicates or unused features. Check long-page accessibility later. |
| **Admin: manual legacy subscription actions** | `AdminSubscriptionsLegacyPage` remains linked as advanced staff-only fallback. | **Do not delete API or route now.** Some old school records may require recovery. Future removal requires migration and documented alternatives. |
| **Legacy assignments, older board modes and protected resources** | Redirect/retirement pages, board login fallback, and legacy saved strokes exist for compatibility. | Preserve while deep-link and data-format usage is unverified. Removing these risks loss of learning records or device access. |

## Important safety decisions

1. **Do not remove a feature by JSX size or age alone.** Large shared/live-classroom components contain safety, offline retry, private resource and recovery logic.
2. **Do not hide data-loading failures as empty states.** An empty preview is hidden only when the content is absent; loading and operational errors remain visible in the appropriate screen.
3. **Do not remove routes.** Direct links and historical Class Memory navigation still resolve.
4. **Do not touch Django data, role permissions, migrations, subscription enforcement or live credentials** as part of UI declutter.
5. **Do not ship a universal onboarding UI that bypasses owner verification.** Coordinator, owner and platform operator remain separate authorities.
6. Source/tests are staged on this branch and must be validated locally before a merge.

## Subsequent cleanup candidates (not safe to delete yet)

1. **Staff console:** test whether institution subscription controls need further separation into access requests and manual adjustments; measure operators who use legacy routes.
2. **Institution coordinator:** observe create class → assign teacher → room → timetable → launch, identify steps/screens that repeat, simplify without changing the underlying permission or shift state machine.
3. **Teaching desk:** measure first-class completion time and controls actually used; move rare options behind menus but keep recovery, saving, keyboard shortcuts, whiteboard tools and resource authorizations.
4. **Student study:** evaluate Class Memory, notebook/date filtering and resource preview across desktop/mobile with real saved lessons; avoid collapsing content discoverability.
5. **Institution teacher:** move assigned class/today's window near the top once the QR/manual PIN handoff is acceptance-tested.
6. **Public/registration/settings:** investigate multi-step verification and student managed-credential edge cases; do not remove the safe password/session/privacy controls.
7. **Package/component cleanup:** separately run a dependency graph and coverage/production usage study before removing any legacy module, route, mock/seed data or CSS rules.

## Functional acceptance matrix

| Scenario | What must still work |
|---|---|
| Home, no materials | No empty materials preview; classes and `/materials` still navigable; directory failure reported |
| Home, shared materials | Preview shows verified linked resources with correct class context |
| Student class, no resource | No duplicate empty card; All materials remains available |
| Student class, loading or failed resource call | Loading visible; error and Retry visible; never pretends that the class has no materials |
| Student class, shared resources and announcement | Both show, links enforce student access |
| Teacher new class, no past lessons | Immediate Prepare to teach action, Past lessons link; no duplicated empty message |
| Teacher saved lessons | One recent history view with Review and Teach again actions |
| Teacher API failure | Retry and failure state remain visible in the history surface |
| Admin, no active teaching and no recent classes | Actionable queues visible; empty live/recent-class panels are omitted |
| Admin with active teaching and classes | Live and recent-class monitoring still available |
| Admin, expanded metrics | All six secondary metrics remain accessible and correct |
| Library under/near quota | Used/total storage visible, details reveal progress; upload, sharing and delete safety unchanged |
| Library with zero resources | No search filters or duplicate upload button; header upload and Add link remain usable |
| Owner/coordinator permissions | No change in client/backend role or invitation authority |
| Smartboard, interrupted lesson, protected file | All prior operational and recovery paths work unchanged |

## Full JSX page inventory (43)

All page files below received a **source-level screen and routing inspection**. “Keep” means there is **not enough evidence to delete** it, not that its UX has passed acceptance.

| Page | Disposition |
|---|---|
| `pages/AdminAccountCreatePage.jsx` | Keep; no safe removal established |
| `pages/AdminAuditPage.jsx` | Keep; no safe removal established |
| `pages/AdminClassesPage.jsx` | Keep; no safe removal established |
| `pages/AdminOverviewPage.jsx` | **Focused cleanup in this branch** |
| `pages/AdminSubscriptionsLegacyPage.jsx` | Needs role-specific workflow and runtime review |
| `pages/AdminSubscriptionsPage.jsx` | Needs role-specific workflow and runtime review |
| `pages/AdminSupportCasesPage.jsx` | Keep; no safe removal established |
| `pages/AdminTeachingRequestsPage.jsx` | Keep; no safe removal established |
| `pages/AdminUserManagePage.jsx` | Keep; no safe removal established |
| `pages/AdminUsersPage.jsx` | Keep; no safe removal established |
| `pages/AuthPages.jsx` | Keep; no safe removal established |
| `pages/ClassBoardPage.jsx` | Keep; no safe removal established |
| `pages/ClassMemoryPage.jsx` | Needs role-specific workflow and runtime review |
| `pages/ClassNotebookPage.jsx` | Needs role-specific workflow and runtime review |
| `pages/ClassOverviewPage.jsx` | **Focused cleanup in this branch** |
| `pages/ClassResourcesPage.jsx` | Needs role-specific workflow and runtime review |
| `pages/ClassShiftApprovalPage.jsx` | Keep; no safe removal established |
| `pages/ClassStudentsPage.jsx` | Needs role-specific workflow and runtime review |
| `pages/CreateClassPage.jsx` | Keep; no safe removal established |
| `pages/InstitutionLessonReaderPage.jsx` | Keep; no safe removal established |
| `pages/InstitutionPage.jsx` | Needs role-specific workflow and runtime review |
| `pages/InstitutionTeacherWorkspacePage.jsx` | Needs role-specific workflow and runtime review |
| `pages/JoinClassPage.jsx` | Keep; no safe removal established |
| `pages/LibraryPage.jsx` | Keep; no safe removal established |
| `pages/LivePreflightPage.jsx` | Needs role-specific workflow and runtime review |
| `pages/LiveTeachingPage.jsx` | Needs role-specific workflow and runtime review |
| `pages/NotFoundPage.jsx` | Keep; no safe removal established |
| `pages/NotificationsPage.jsx` | Keep; no safe removal established |
| `pages/PublicLandingPage.jsx` | Keep; no safe removal established |
| `pages/RetiredAssignmentsPage.jsx` | Keep; no safe removal established |
| `pages/SessionSummaryPage.jsx` | Keep; no safe removal established |
| `pages/SettingsPage.jsx` | Needs role-specific workflow and runtime review |
| `pages/SharedMaterialsPage.jsx` | Needs role-specific workflow and runtime review |
| `pages/StudentClassPage.jsx` | **Focused cleanup in this branch** |
| `pages/StudentClassResourcesPage.jsx` | Keep; no safe removal established |
| `pages/StudentClassesPage.jsx` | Needs role-specific workflow and runtime review |
| `pages/StudentLiveJoinPage.jsx` | Keep; no safe removal established |
| `pages/StudentLiveStagePage.jsx` | Needs role-specific workflow and runtime review |
| `pages/StudentResourcePage.jsx` | Keep; no safe removal established |
| `pages/SupportPage.jsx` | Keep; no safe removal established |
| `pages/TeachingAccessPage.jsx` | Needs role-specific workflow and runtime review |
| `pages/UnifiedClassesPage.jsx` | Needs role-specific workflow and runtime review |
| `pages/WorkspaceHome.jsx` | **Focused cleanup in this branch** |

## Full shared JSX component inventory (47)

All components below received a **source-level control/structure inspection**; larger and role-sensitive components are flagged for deeper acceptance.

| Component | Disposition |
|---|---|
| `components/AdminShell.jsx` | Keep; no safe removal established |
| `components/AuthShell.jsx` | Keep; no safe removal established |
| `components/AuthTypewriterTitle.jsx` | Keep; no safe removal established |
| `components/BoardTeacherResourceStage.jsx` | Keep; no safe removal established |
| `components/BoardWhiteboard.jsx` | Keep; no safe removal established |
| `components/BrandIcon.jsx` | Keep; no safe removal established |
| `components/BrandMark.jsx` | Keep; no safe removal established |
| `components/ClassBoardDayView.jsx` | Keep; no safe removal established |
| `components/ClassMaterialComposer.jsx` | Keep; no safe removal established |
| `components/ClassMemoryCanvas.jsx` | Keep; no safe removal established |
| `components/ClassRequestList.jsx` | Keep; no safe removal established |
| `components/ClassWorkspaceHeader.jsx` | Keep; no safe removal established |
| `components/ClassroomLoadNotice.jsx` | Keep; no safe removal established |
| `components/EndTeachingSessionDialog.jsx` | Keep; no safe removal established |
| `components/GlobalSearchDialog.jsx` | Keep; no safe removal established |
| `components/InstitutionAccessRequestPanel.jsx` | Keep; no safe removal established |
| `components/InstitutionAccessReviewPanel.jsx` | Keep; no safe removal established |
| `components/InstitutionClassroomAccess.jsx` | Needs role-specific workflow and runtime review |
| `components/InstitutionDetailPanel.jsx` | Keep; no safe removal established |
| `components/InstitutionLeadershipPanel.jsx` | Keep; no safe removal established |
| `components/PresentationWorkspace.jsx` | Keep; no safe removal established |
| `components/ResourceDocumentSurface.jsx` | Keep; no safe removal established |
| `components/ReuseLessonAcrossClasses.jsx` | Keep; no safe removal established |
| `components/RouteStatusPanel.jsx` | Keep; no safe removal established |
| `components/SecuritySettings.jsx` | Keep; no safe removal established |
| `components/ServerStudentEnrollmentDialog.jsx` | Keep; no safe removal established |
| `components/SettingsShell.jsx` | Keep; no safe removal established |
| `components/SharedBoardTeachingDesk.jsx` | Needs role-specific workflow and runtime review |
| `components/SkeletonLoaders.jsx` | Keep; no safe removal established |
| `components/StudentAccessManagerDialog.jsx` | Keep; no safe removal established |
| `components/StudentClassAccessMessage.jsx` | Keep; no safe removal established |
| `components/StudentClassMemoryView.jsx` | Keep; no safe removal established |
| `components/StudentCredentialDialog.jsx` | Needs role-specific workflow and runtime review |
| `components/StudentStudyWorkspace.jsx` | Needs role-specific workflow and runtime review |
| `components/TeachingConflictRecoveryPanel.jsx` | Keep; no safe removal established |
| `components/TeachingContextSurface.jsx` | Needs role-specific workflow and runtime review |
| `components/TeachingPopover.jsx` | Keep; no safe removal established |
| `components/TeachingSaveIndicator.jsx` | Keep; no safe removal established |
| `components/TeachingSurfaceSwitcher.jsx` | Keep; no safe removal established |
| `components/TimetableDatePage.jsx` | Keep; no safe removal established |
| `components/TimetableEditor.jsx` | Needs role-specific workflow and runtime review |
| `components/TimetableLessonDrawer.jsx` | Keep; no safe removal established |
| `components/TimetableWorkspace.jsx` | Needs role-specific workflow and runtime review |
| `components/VerificationLayout.jsx` | Keep; no safe removal established |
| `components/WeeklyRoutinePanel.jsx` | Needs role-specific workflow and runtime review |
| `components/WhiteboardBackgroundPicker.jsx` | Keep; no safe removal established |
| `components/WorkspaceShell.jsx` | Keep; no safe removal established |

## How to validate

From a safe local checkout of this audit branch:

```bat
npm run check
```

Then test all entries in the functional matrix with an isolated development backend. No new database migration is required by this audit branch; its parent onboarding branch may still require its existing migration. Browser testing must include permissions, school data and saved classroom artifacts. Do not use a live production database as a disposable test environment.

**Release gate:** This cleanup is deliberately a separate draft PR against the existing institutional onboarding branch. Do **not** merge either PR into main until the parent branch's authorization changes and both frontend/backend/runtime tests are accepted.
