# Original 745-commit history: recovery and legacy branch cleanup

Audit date: 2026-10-31. This complements BRANCH_INTEGRATION_AUDIT_2026-10-30.md.

## Verified findings

- Original development head is 7073bd171355f91ac63fa0303552f2af391a134b, the former Windows Kakshya main.
- Current root-based main (6a5c4d5 before this audit update) and original head have NO common Git ancestor. The 745-ahead count is the length of the old independent history, NOT proof of 745 distinct missing features.
- Tree-to-tree audit found 48 files modified, 9 only in the original and 10 only in the current implementation. This source-level comparison does not prove parity. Key original-only files include src/lib/annotationEditing.js, src/lib/annotationEraser.js, src/lib/startupRoutes.js, and tests/startup-performance.test.mjs. New current-only files include the read-only class material audit, file-safety checks, Security settings and updated authentication tests.
- All 16 non-main branch tips were checked as of this audit. 15 have no common ancestor with current main; the single shared-ancestry draft security PR was closed after porting the security UI. Branch code is not necessarily integrated simply because the tip is historical.
- The user's PostgreSQL audit confirmed Samir's own Library/file matches: one visible resource, with two resources correctly hidden as other teacher-owned uploads.
- Last reported local npm run check: 206 passed / 6 failed; later commit 6a5c4d5 changed code and assertions but no user-provided successful rerun is available.
- Latest GitHub Actions jobs for frontend and browser smoke failed with runner_id=0 and zero executed steps; do not treat these as code-test passes or failures.
- The active application removed locale selection and Nepali translation dictionaries. Old branches and old git commits can still contain the retired work as history; this is not active product behavior.

## Safe retirement procedure

Use scripts/archive-legacy-branches.ps1 from the original C:\Users\PC\Desktop\Kakshya, on a clean tracked main fully updated from origin. It verifies exact branch SHAs, creates 17 GitHub tag references (original 7073bd1 plus 16 feature tips), verifies the remote tags, then optionally tests and deletes the 16 old branch names with -Prune. It never deletes main or changes PostgreSQL. If a branch tip changes, it stops for a new audit.

Run from Windows Command Prompt:

    git pull --ff-only origin main
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\archive-legacy-branches.ps1
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts\archive-legacy-branches.ps1 -Prune

The second invocation runs npm run check and refuses to prune if tests or build fail. This retires BRANCH NAMES, but deliberately keeps all old commits reachable via archive tags. Never erase the original-history tag before the old work has been reconciled.

## Required to resume the original development lineage

1. Verify original 7073bd1 is accessible from backup/original-main-7073bd1 or tag archive/kakshya-2026-10-31/original-main-7073bd1.
2. Create a temporary integration branch from that original commit. Keep active main functional while the work is integrated.
3. Review each of the 67 differing file paths and distinguish superseded architecture from missing functionality; do not wholesale restore older PrivateApp/PublicApp, or replace the verified teacher-owned resource checks.
4. Port new resource ownership enforcement, CSRF/security settings, data safety, and relevant bug fixes into the original lineage. Intentionally exclude all language/locale selection code.
5. Verify teacher and student ownership, live classroom, whiteboard recovery, saved Class Memory, and the frontend and backend suites in a safe environment; never run Django's standard test runner on the user's persistent PostgreSQL database.
6. Only after acceptance and a reviewed history strategy should the main ref move onto the original lineage, without force-pushing away the new security work. A mechanical unrelated-history merge is not sufficient for code correctness.

The branch deletion step and the original-history integration step are independent; cleanup cannot substitute for integration.
