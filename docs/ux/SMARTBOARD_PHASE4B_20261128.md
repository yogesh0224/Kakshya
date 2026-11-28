# Phase 4B — Physical classroom board

Stacked on #365 corrected head a545d5a72b67c1f05d25d8f968edba4561c5afc9. Frontend-only. Existing protected teaching desk and Class Memory commit transaction unchanged.

- Touch keypad, masked PIN, explicit cancel, disabled PIN editing during requests; clear entry on hidden page or no longer eligible roster.
- Waiting, coordinator preparation, opening approval, cancelled and completed states; QR enlarged, room transfer remains explicit. No PIN or QR actions when board status unavailable.
- Synchronous lock for QR generation, teacher start and unpair; refresh fence invalidates pre-action polls. PIN result validates restricted receipt, then waits for actual lobby state rather than optimistically mounting teaching desk with missing turn timestamp. Confirmed Class Memory handoff still requires saved/memory_id/ended receipt, then pauses new actions until fresh roster.
- Basic lobby shape validation, expired/malformed challenge rejection, visible error stays until action or manual refresh. No new permissions or persistent PINs. Backend authorization authoritative. No changes to actual teaching canvas, checkpoint or automatic preparation rules.
- Local manual acceptance at 100% on smartboard: touch and keyboard PIN, missing PIN, invalid/locked PIN, duplicate taps, overlapping classes, QR expiry and manual opening, offline before/after PIN response, revoked session, two teacher turns and Class Memory saves, reload recovery. Verify slow polls and last teacher lesson preserved. Browser/Django/npm suite not run by author; existing isolated DB permission blocker persists.

No new DB/migration required. Review branch only; no production deployment.
