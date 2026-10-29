# Branch integration audit

Date: 2026-10-10

This document records the branch audit performed before integrating the Django-backed Kakshya stack into `main`.

## Already incorporated through main

- `product/teaching-desk-classroom-tools-v1` — merged by PR #51.
- `ui/public-auth-bridge-v1` — merged by PR #52.
- `ui/v1-promise-trust-refinement` — merged by PR #54.
- `product/teaching-session-bridge-v1` — superseded by PR #50.
- `product/teaching-session-bridge-v1-polish` — superseded by merged PR #51.

The current integration stack descends from the main commit containing those merged UI/product changes, so they remain present.

## Current Django integration lineage

The validated lineage is:

1. `backend/django-postgres-foundation-v1` / PR #53
2. `integration/django-auth-session-v1` / PR #56
3. `integration/django-class-memberships-v1` / PR #57
4. `integration/django-class-resources-v1` / PR #58
5. `integration/django-resource-storage-v1` / PR #59
6. `integration/django-teaching-memory-v1` / PR #60
7. `integration/django-admin-console-v1` / PR #61
8. `integration/django-admin-operations-v2` / PR #62
9. `integration/django-admin-control-plane-v3` / PR #63
10. `fix/live-class-memory-resource-preview-v1` / PR #64

Each branch in this chain is a direct descendant of the previous branch head.

## Superseded authentication branch

`integration/django-auth-v1` / PR #55 diverged from the final session-auth implementation. It is not safe to merge directly because doing so would reintroduce an obsolete frontend API layer.

Two useful capabilities from that branch were audited and carried forward onto the final stack instead:

- server-backed forgot/reset-password flow;
- `seed_demo` development management command.

The password-reset implementation now uses the current `authenticateApi.js` transport and the current user model, including clearing `must_change_password` after a successful self-service reset.

## Pre-merge hardening

The final stack also includes:

- explicit authentication requirements on user support endpoints;
- atomic admin account/access updates;
- atomic teaching-request resolution;
- server-side rejection of teaching approval for inactive users;
- regression tests for those behaviors.

## Merge safety rule

Do not merge the stale superseded branch heads independently after the final integration branch is merged. Their preserved functionality is already represented in the validated final lineage, while their old code could overwrite newer frontend/backend behavior.


## 2026-10-21 follow-up branch and PR audit

Baseline: `main` includes merged #203 (`23eb985`) and #204 (`1df404c`). GitHub PR and branch comparison were rechecked against the updated main. A changed Git commit graph does **not** by itself show a missing feature after squash merges; do not blindly merge diverged drafts.

### Pull request disposition

- **Merged / retained:** #203 (offline recovery, dense document checks, private memory bookmarks) and #204 (cross-memory bookmark state and no pen before session hydration). Do not close the hardware-acceptance Vision issues just because CI passed.
- **Closed unmerged / superseded by accepted main work:** #170 (#131-133), #178 (#134/#148/#154), and #179 (#152/#154). Their original issue work was completed through later merged batches and validated on main.
- **Closed unmerged / outside approved in-person scope:** #65, #66, #67 and #68 (LiveKit / online and hybrid communications, with dependent stacked branches). Do not resurrect these merely for branch cleanup.
- **Preserve open draft #73:** classroom-material bulk upload, preview and visibility management is not proven equivalent to accepted main behavior. Its branch is 274 commits behind at audit; this requires an independently scoped comparison and teacher acceptance before any merge.
- **Active #149 verification:** the new startup-hydration Chromium regression is developed separately on `test/classroom-hydration-browser-regression-149-20261021`, pending CI and review at the time of this note.

### Remote branch disposition

The following are **deletion candidates after confirming no active worktree or unpublished dependent changes**. They are historical superseded/squash-merged, declined product-scope, or behind-only heads. Preserve their merged PRs and GitHub history rather than merging old code into main:

```text
chore/retire-dormant-ui-150-20261021
feat/batch-past-lessons-memory-reuse-131-132-133
feat/batch-settings-support-stale-links-152-154
feat/batch-student-find-study-follow-135-136-137
feat/batch-teaching-performance-link-recovery-134-148-154
feat/class-memory-search-bookmarks-v1
feat/teacher-memory-bookmarks-75-20261021
fix/admin-action-safety-153-20261021
fix/auth-public-accessibility-151-20261021
fix/livekit-diagnostics-student-stage
fix/memory-bookmark-navigation-race-20261021
fix/verified-browser-suite-preview-recovery-149-74-20261021
fix/verified-classroom-support-recovery-20261021
integration/realtime-classroom-communication-v1
integration/realtime-classroom-media-v1
performance/classroom-efficiency-v1
test/dense-pdf-pptx-vision-74-20261021
test/extended-memory-revisits-75-20261021
test/offline-save-two-tab-149-74-80-20261021
test/real-browser-roles-149-20261021
test/vision-resilience-dense-memory-200-201-202-20261021
```

Retain `main`, the #73 materials-management head `feat/classroom-materials-management-v1`, and the active #149 test branch until its PR is merged.

**Remote deletion limitation:** the currently connected GitHub operations can merge and close PRs but cannot delete Git refs. The above branches therefore remain on GitHub until removed through GitHub's Branches page or an authenticated `git push origin --delete BRANCH`. This audit does not claim that remote deletion has occurred.

### Outstanding completion gates

Issues #74, #75, #80, #82 and #149 retain genuine manual acceptance criteria: Windows stylus/zoom and external projector accuracy, 45-minute teaching continuity, teacher/student memory privacy, and accessible responsive browser walkthroughs. Automated tests complement, but cannot replace, those device and owner acceptance checks.
