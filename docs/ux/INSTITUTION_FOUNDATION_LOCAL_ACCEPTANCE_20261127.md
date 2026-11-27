# Institution foundation — Phase 1 local acceptance

Tracking #350 and #351; draft PR #357. Branch: fix/institution-foundation-phase1-20261127.

## Release policy (owner instruction, 2026-11-27)
Kakshya is already deployed. All improvement work is on review branches. Owner pulls the branch and tests on their device with a local frontend and isolated development backend/database. Do not merge to main, deploy, change production infrastructure, use production data, run production migrations, or change production settings before explicit owner approval. Existing CI may run normally; no deployment workflow changes are part of this work.

## Local checkout (Windows Command Prompt)
From the existing repo, first inspect `git status`. Preserve any uncommitted work before switching.
```bat
git fetch origin
git switch --track origin/fix/institution-foundation-phase1-20261127
npm ci
npm run check
npm run dev
```
If the local branch already exists:
```bat
git switch fix/institution-foundation-phase1-20261127
git pull --ff-only origin fix/institution-foundation-phase1-20261127
```
Use the usual local Django startup and verify the frontend API base URL and database are local before any write tests. Never copy production credentials into this checkout.

## Phase 1A + 1B acceptance
- [ ] Owner, coordinator, legacy manager: same section navigation on Overview/People/Classes/Classrooms, active section clear; institution name and role persist; one/many organizations, long names, 360/768/1366 px and 150–200% zoom.
- [ ] Switch institutions on delayed network; stale GETs and writes cannot update the new context; explicit invalid org URL displays unavailable rather than another school; retry works.
- [ ] Create/invite/assign modal: keyboard focus enters form, Tab stays in dialog, Escape closes non-credential dialog, focus restores to opener; keyboard skip link; errors appear in dialog; duplicate submit blocked.
- [ ] One-time credential screen: no Escape dismissal, explicit Done; copy success and denied-clipboard fallback; no persistent credentials; no stale copy feedback after switch.
- [ ] Weekly and date editors: unsaved edits protected when using institution tabs, switching institution, global sidebar/account links, explicit sign-out, room/teacher navigation, reload/close; Cancel stays, discard proceeds; no second date editor replacing draft; no leave while saving using these explicit actions.
- [ ] Failed save retains draft; successful save verifies server and shows correct scope; ensure no date-only action alters recurring routine.
- [ ] Browser Back/Forward: owner reported draft loss during local testing (exact exit not specified). Follow-up uses a single data-router root and scoped POP blocker before unmount; existing routes remain in the descendant Routes tree. Cancel must preserve URL, fields and editor; confirm must reach the original history destination. Test weekly, date, cross-institution and cross-route, repeated Back/Forward. Arbitrary programmatic PUSH/REPLACE still relies on explicit guard at caller. No history monkey-patch or deployment change. Browser regression test added but not executed by branch author.
- [ ] Verify personal routes, auth redirects, student/teacher roles, existing deep links and shared workspace navigation. No changes to permissions or schema.
- [ ] npm run check and role-separated browser tests; document exact outcomes and screenshots before approval.

Source-level tests are not equivalent to a browser/build pass. No full runtime testing has been performed by the branch author.
