# Board-first QR room pairing — 27 November 2026

**Development only:** `feat/institution-school-pilot-flow-20261124` / draft PR #349. No main merge, production deployment, database migration, or live pairing took place.

## Why this exists

A physical smartboard should not require manually entering a 32-character case-sensitive one-use code from a coordinator's computer. That long code remains available as a compatibility/manual fallback, but the default setup is now **board displays QR → coordinator's phone approves room**.

## Coordinator workflow

1. In **Institutions → Classrooms → Rooms & boards**, create a room and assign one or more classes. Creating a room no longer forces the old long-secret dialog.
2. On the **physical smartboard**, open `https://kakshyaa.com/classroom` (or the matching locally hosted Kakshya instance). Choose **Show pairing QR**.
3. The board displays a first-party QR and a six-digit **physical verification number**. These are for device setup, NOT teacher shift authorization or a daily PIN.
4. On their **own signed-in coordinator phone**, scan the QR. The `/classroom/pair` page lists only institutions where that user is an authorized owner/coordinator/legacy manager, then offers their enabled assigned rooms.
5. Choose the exact room, look at the physical board, type its six digits on the phone, and explicitly tap **Approve pairing**. If replacing an already-paired board, the page warns about disconnecting its old session; the backend refuses replacement while a teacher turn remains unfinished.
6. The board polls in the background and automatically claims a **restricted HttpOnly room-board cookie** after approval. The coordinator's personal account session/PIN/Library is not copied to the board. Coordinator Rooms & boards should then report paired; actual `Online now` still requires a recent board heartbeat.
7. Ordinary scheduled teaching still follows the separate **class opening QR → teacher approval → daily teacher PIN → lesson → Class Memory** flow.

**Manual fallback:** On the coordinator's room card choose **More → Manual setup code** (or **Replace setup code** for an already paired board). On the board expand **Manual setup code (backup)** and type/paste the existing 32-character secret. This remains useful when a coordinator phone camera is unavailable.

## Security boundaries

- The board generates **two independent 256-bit random tokens**: a QR approval token and a secret claim token. Only the QR token appears in the QR; the claim token stays in board browser memory and is never serialized into a URL, account store, coordinator response or QR.
- The six-digit number is only a physical matching check. It grants **nothing** by itself. The coordinator must have active institution-management access, choose a valid room and prove knowledge of the scanned QR challenge. Compare uses a constant-time function; per-IP and per-challenge rate limits protect abusive attempts.
- Requests expire after **10 minutes**, and one coordinator approval and board claim can each happen **once**. A stale, previously approved or wrong-room claim fails closed.
- Approval does **not** issue a device cookie. The final board claim locks institution/room rows, rechecks coordinator membership, room enabled/assigned status and unmodified room generation, then increments the generation, invalidates previous manual pairing codes/room sessions/unspent activation challenges, creates a new limited room cookie and records a scoped audit.
- Both QR pairing and manual **Replace setup code** refuse to interrupt an unfinished teacher turn, even if its shift has run past schedule or the old board is disconnected.
- Board pairing remains distinct from teacher PINs, QR shift opening and personal Library authentication.
- No new persistent model: the pending ten-minute challenge lives in the shared Django cache. **Production requires shared Redis**, as already required for institution lobby access. If Redis is unavailable, fail closed; start a fresh QR on recovery. With local in-process cache, open the board and coordinator against the same local Django process.

## Local test commands

Use isolated in-memory SQLite test settings, not the current Kakshya application database:

```bat
git pull --ff-only
python backend/manage.py check
python backend/manage.py test classroom_access.test_room_qr_pairing classroom_access.test_room_pairing --settings=kakshya.test_inmemory_settings
python backend/manage.py test operations.tests classrooms.tests classrooms.test_board_turn_revocation teaching.tests teaching.test_payload_limits teaching.test_memory_pagination teaching.test_institution_personal_session_boundary classroom_access.test_room_presence --settings=kakshya.test_inmemory_settings
npm run check
```

### Two-browser local manual test

- Run your normal localhost frontend and backend as usual. In Browser A open `http://localhost:5173/classroom` while signed out from personal Kakshya.
- Choose **Show pairing QR**. Since localhost is unreachable from a phone on another device, use the displayed **Copy QR approval link for local testing** option.
- Paste that URL in Browser B **on the same PC**, with a separate profile signed in as an institution coordinator. Select the matching room and enter the six digits seen in Browser A.
- Browser A should pair by itself, acquire its own HttpOnly restricted cookie and show the room lobby. Confirm that Browser B remains a coordinator, Browser A does **not** inherit that account, and a second attempt to reuse the QR cannot create another session.
- Do **not** scan localhost QR from an unrelated phone. For physical hardware review, use the deployed site or a supported network-accessible local origin that both devices can reach.

## Release checks

The new flow was committed through the connected GitHub repository but **Django and npm tests have not been executed from this connector**. Tests and browser hardware acceptance are required before merging. In addition, validate real Redis multi-worker handling and PostgreSQL transaction/row lock ordering under simultaneous approvals, code rotation and re-pair attempts. Current live QR/PIN classroom functionality remains unchanged until this feature branch is deployed.
