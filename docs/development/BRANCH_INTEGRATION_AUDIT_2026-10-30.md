# GitHub branch integration audit — 2026-10-30

## Scope and safety

Audited **all 17 remote branches** of `yogesh0224/Kakshya`, including `main`, plus open pull requests. The current GitHub `main` contains the teacher-material isolation changes verified using the existing PostgreSQL audit. **Do not reset, force-push, or merge unrelated Git histories to integrate older feature branches.** The original Windows working directory (`C:\Users\PC\Desktop\Kakshya`) had local `main` at `7073bd1` with `ahead 745, behind 27`, plus untracked files, when the user reported it. Its unpushed commits cannot be fully audited from the GitHub connector. Preserve it.

GitHub's `compare main...<branch>` reports **no common ancestor** for 15 non-main branches. Only `ux/settings-account-security-main-20261029` shares history with the current root-based `main`; its [PR #246](https://github.com/yogesh0224/Kakshya/pull/246) is **draft**, with an unchecked test plan, and was 8 commits ahead and 26 behind at the first audit. The PR deliberately *retires* Nepali/locale selection, conflicting with the older Nepali locale and workflow branches. Its server-side password-reuse check is already present independently in `main`. The draft PR's standalone security-settings work has since been ported to current main without merging its outdated test and Git history. The locale selector was removed from active main.

The old branches below were compared against their shared older source commit `7073bd1` for scope; this comparison does **not** make their history compatible with GitHub `main`.

## Branch inventory (17 of 17)

| Remote branch | Changes relative to older baseline / purpose | Integration decision |
| --- | --- | --- |
| `main` | Root-based active line, current teacher-owned resource API, caches and preflight; read-only class-material ownership audit | **Keep as integration target**, never overwrite it |
| `content/homepage-feature-copy-20261022` | In-person teaching, Class Memory, student revisiting marketing text | **Source changes ported onto main**, without merging incompatible ancestry |
| `ux/centered-loading-experience-20261029` | Route loader, accessibility and class loading screens (4 commits) | Review against current `App.jsx`; old `PrivateApp.jsx` path no longer exists |
| `ux/first-teacher-lesson-path-20261028` | First-lesson journey, class composer/overview, browser harness (22 commits) | Requires rebase/compatibility tests; touches material workflow |
| `ux/fix-trust-copy-class-search-20261029` | Honest product copy and no-result class search (3 commits) | Manual source diff needed; overlaps landing copy and class directory |
| `ux/honest-nepali-locale-20261029` | Partial Nepali translation disclosure and local-only settings | **Retired**: the user removed language/locale selection from active product |
| `ux/local-acceptance-all-audit-20261029` | Combined 21-commit acceptance branch, many overlapping features across backend, class and auth | **Do not wholesale import**; supersets other branches; high regression risk |
| `ux/nepali-class-join-flow-20261029` | Localize join-class workflow (2 commits) | **Retired language work**; do not merge |
| `ux/nepali-classes-directory-20261029` | Localize classes directory (1 commit) | **Retired language work**; do not merge |
| `ux/nepali-lesson-preflight-20261029` | Localize lesson preparation (5 commits) | **Retired language work**; must not overwrite preflight ownership protections |
| `ux/nepali-teaching-onboarding-20261029` | Localize teaching-access onboarding (2 commits) | **Retired language work**; do not merge |
| `ux/pending-class-requests-20261029` | Class requests and membership APIs/UI (6 commits) | Backend permissions and requests need independent security/regression review |
| `ux/readable-page-type-20261029` | Semantic type sizing and student material filter legibility | **Source changes ported onto main**, without merging incompatible ancestry |
| `ux/retire-unwired-demo-search-20261029` | Global search and removal of misleading demo UX (3 commits) | Review existing `GlobalSearchDialog.jsx` and current routing first |
| `ux/settings-account-security-20261029` | Security settings/password UI on old `PrivateApp.jsx` layout | Superseded by related root-based PR variant; don't merge both |
| `ux/settings-account-security-main-20261029` | Security UI plus removal of language settings; 8 commits, draft PR #246 | **Superseded**: independently ported security and removal into current main; draft PR closed |
| `ux/workspace-accessibility-actions-20261029` | Accessibility and workspace actions (3 commits) | Manual port, since current `App.jsx` architecture differs |

## What was actually integrated

The **file changes**, not the old Git history, of two low-risk branches were ported onto current GitHub `main`: `src/pages/PublicLandingPage.jsx`, `src/index.css`, and `src/pages/SharedMaterialsPage.jsx`. They have no classroom authorization or PostgreSQL schema changes. Because the branches have no common ancestor with `main`, **do not mark their historical branch tips as merged**.

The teacher-material privacy fix is *already on main*; the newer source port must retain per-teacher file ownership checks in `backend/classrooms/views.py`, `src/lib/localClassResources.js`, `src/lib/classResourcesApi.js`, and `src/pages/LivePreflightPage.jsx`.

## Remaining gates before branch integration

1. **Resolved:** User chose to remove language selection and partial Nepali translations. The active app is now English-only; do not revive retired language branches.
2. Rebase or manually port each remaining branch onto the **current** root-based `main`, reviewing overlapping files and avoiding regression of teacher-material isolation.
3. Run `npm run check`, Django tests against a **disposable test DB** (not the user's persistent `kakshya` database), and role-specific real-browser checks.
4. Restore GitHub Actions runner execution. During this audit, recent jobs reported `runner_id=0`, zero executed steps, and failed before tests actually ran.
5. Reconcile the original local 745-commit history by a separate backup/commit inventory and intentional port. Do not use `git pull --allow-unrelated-histories` or `git reset --hard` to paper over the mismatch.

**Do not delete the legacy branches** until their contents have been reviewed and the local history preserved.

## Resolution: single original Windows folder and retired language feature

At the user's request, `main` now contains a dedicated authenticated Security settings page, with the Language & Locale page/menu removed. Legacy locale URLs redirect to Profile. The English compatibility translation keys remain for existing call sites; saved prior locale settings are ignored. The root-based version was ported from the compatible security branch without mixing in old histories.

The original `C:\\Users\\PC\\Desktop\\Kakshya` folder is the desired working directory. To reconcile it with GitHub `main`, **first create a backup Git branch that points at its old 745-commit local history**, then switch local `main` to track `origin/main`. Keep untracked files, local `backend/.env`, and the persistent PostgreSQL database. The duplicate `Kakshya-updated` folder is a *registered Git worktree*; remove with `git worktree remove` **after** the working copy is corrected, not by deleting its directory before worktree cleanup.

The non-main legacy refs are historical snapshots, not active shipping versions; branch removal or force-repointing is unnecessary and would erase unrelated unmerged work. Leave them untouched unless their content has been separately archived. The active app must not expose language selection or interpret saved Nepali preferences.
