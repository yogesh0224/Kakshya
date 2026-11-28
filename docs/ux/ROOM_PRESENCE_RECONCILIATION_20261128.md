# Reconciliation 2 — board presence

Port from #349 onto #372, without replacing the short-code board pairing or CM-2B capture. Presence is not a teaching grant. A room-scoped CSRF-protected heartbeat writes ephemeral session/generation-bound cache metadata every 20 seconds while the board is visible. Server reports online within 75 seconds, offline after that if a prior heartbeat exists, unknown if no data/cache unavailable. Room list refreshes every 30 seconds while visible, discards old org responses and expires previous presence claims if no successful directory refresh for 45 seconds (checked every 5 seconds), without flickering on routine polls. No database migration or heartbeat database write; cookie validity still uses DB reads. Old backend responses lacking status show connection unknown.

## Local verification
- npm run check; python backend/manage.py check.
- Run classroom_access.test_room_presence only with isolated disposable Django test settings.
- Two separate browser profiles: coordinator room list and paired board. Observe unknown before reporting, online after reporting, offline after stopping the visible board and waiting 75 seconds plus coordinator refresh. Pairing remains intact; teacher PIN/approval still required.
- Check wrong/old cookie, logout, re-pair, hidden board, network loss, room removal and active lesson handoff. Verify room directory refresh doesn't close dialogs or erase drafts.
- Production requires shared cache (Redis); local process cache is not a multi-worker verification.

No new migration or deployment; inherited pending migrations still require review. Full Django/frontend/browser tests not executed here. QR pairing and emergency recovery are separate reconciliation tasks.
