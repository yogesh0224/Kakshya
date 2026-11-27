# Phase 3B.1 — Short-code board enrollment

Stacked on Phase 3 draft PR #358. New migration 0009 is additive. Do not apply to production or merge before owner approval. Existing pairing cookies, legacy class login and long setup codes are unchanged.

Board starts request, displays six digits for five minutes. A 256-bit device secret is returned to the board only, held in memory, hashed at rest. Short code is HMACed with SECRET_KEY and unique until expiry. Coordinator approval is authenticated, institution scoped, throttled by account/org/global and audited. Board status and claim are CSRF-protected, require the strong device secret, and never grant personal teaching rights. Board must confirm displayed room before claim. Claim locks institution/room/request, rechecks current coordinator membership, room generation/name and existing session; consumes request, issues existing restricted HttpOnly cookie, clears personal auth. Cancel invalidates the request; closing/reloading abandons it until expiry. A paired room cannot be replaced by this flow. Legacy code still available under advanced setup. No secrets in URLs or persistent browser storage. Shared atomic cache required in production; rate limit sizing and simultaneous PostgreSQL claims require staging verification. Short codes remain vulnerable to social engineering: only approve the digits physically shown on the intended board.

Local verification (Windows CMD; verify LOCAL API/database and activate existing venv first):
```bat
cd backend
python manage.py makemigrations --check --dry-run
python manage.py test classroom_access.test_board_connection classroom_access.test_room_pairing
python manage.py migrate classroom_access
cd ..
npm run check
npm run dev
```
Run migrations only on a backed-up development DB after checking settings. Backend restart required. Test using a separate browser profile or private window for the board (same site origin). For a physical device, configure LAN API/frontend and CSRF origins locally; localhost on that device cannot reach laptop. No production settings changes.

Manual: create room without auto long code; board Get connection code; enter it in Connect board; verify pending status before confirmation; wrong room restart; correct room confirm, refresh directory; expired/cancelled codes, lost network, duplicate clicks, denied teacher, replacement refusal, legacy long code, existing paired room unaffected, QR/PIN/teacher isolation. Browser and Django suites have not been executed by author.
