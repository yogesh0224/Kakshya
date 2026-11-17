# Admin operations QA: issue #153

This batch changes confirmation and request feedback, **not** Django permissions or audit-event writes. Do not close #153 without role/account testing.

| Screen | Check |
| --- | --- |
| Overview | empty/error/slow API, 390px viewport and 200% zoom, summaries match server |
| Accounts | search/filter; staff can't disable themselves; deactivate, restore, disable teaching; cancel confirmation |
| Create account | validation and generated temporary credentials; do not expose them to another user |
| Account detail | identity edits, teaching permission, reset credentials; cancel and server error |
| Classes | active/suspend/archive restore; confirmation mentions session interruption; reason audited |
| Teaching requests | approve/decline; cancellation and one server mutation only |
| Institutions & subscriptions | add/remove teacher, pause institution, create subscription, update plan/status/seats/date; cancel prevents request and reverts control |
| Support cases | cannot resolve without note; verify audit and user-visible resolution |
| Audit history | logged actions with actor and timestamp; offline/403/500 never impersonate “no events” |

## Two-account verification
1. Sign in as staff, perform one test change per section, verify a newly recorded Django audit event (actor, target, action, time).
2. Sign out; sign in as unrelated student and as teacher. Open **every** `/staff-console-9f3c2a71` route and call admin endpoints directly: must be rejected by the backend, not merely hidden in navigation.
3. Set network offline/slow and simulate 403/500. Confirm errors are visible and previous data isn't represented as authoritative.
4. Check 390, 768, and 1440px viewport widths and 200% browser zoom; keyboard-only navigation, focus, labels, and horizontal-scrollable tables.
5. Verify rerender after a confirmed subscription edit. Canceled/failed seat or date edits should revert to the server value.

Browser QA and backend tests are mandatory for acceptance; the Node suite is only a regression safety net.
