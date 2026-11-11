# Kakshya smartboard — automatic startup and room-session renewal

**Development branch:** `feat/classroom-shift-edit-manual-opening-20261109`  
**Do not merge/deploy before local verification.** This change has no database migration.

## Physical Windows board: one-time administrator setup

On each **physical smartboard PC**, create or use a dedicated Windows account for that room. Do not use a teacher's personal Windows/browser account.

1. Ensure a current Microsoft Edge or Google Chrome is installed.
2. On the board PC, pull the Kakshya development branch or securely transfer the reviewed installer script.
3. From a Windows PowerShell terminal, run (replace the example HTTPS address):

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\install-smartboard-startup.ps1 -BoardUrl "https://YOUR-KAKSHYA-DOMAIN/classroom" -Browser Edge -LaunchNow
```

The installer creates a **per-user Startup shortcut** and copies a small launcher into the room account's `%LOCALAPPDATA%\Kakshya` directory. The launcher waits for the `/classroom` page to respond before opening an app-style fullscreen browser window with a dedicated **persistent browser profile**. While the site is unreachable, its PowerShell window reports retries every 10 seconds; it does not silently open an unusable browser error page. It does not automatically sign into Windows, configure an operating-system kiosk lockdown, change a machine-wide security policy, or start Django/Vite.

4. In Kakshya Institution → Classrooms → Rooms & boards, issue **Pair board** for the room. Paste the setup code **once** in that PC's `/classroom` window. Don't transfer the browser profile to another room.
5. Restart the board, sign in to the same Windows account, and confirm the same room name appears **without** another pairing code.

On future Windows sign-ins, the Startup shortcut checks for Kakshya and opens it once available. If Windows sign-in is required, an administrator must sign in first; this script never enables passwordless Windows logon. The installer requests the process-only `RemoteSigned` policy for the launcher; stricter organization-enforced script restrictions may require IT to approve it.

### Local development

For testing on **the same computer** running Vite, `-BoardUrl "http://localhost:5173/classroom"` is allowed. A different board computer **cannot** reach the teacher's `localhost`. For multi-device testing and a pilot, use a reachable HTTPS origin; configure any private DNS or certificate through school IT. The frontend must be reachable when the browser starts. If the **frontend itself** is offline at Windows sign-in, the startup launcher continues checking until it responds. Once the frontend has loaded, React retries transient Django failures. If the frontend stops responding **after** its browser window has already opened, the page may still need a manual reload; this slice does not install a browser watchdog or bypass Windows startup controls.

### Remove

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\install-smartboard-startup.ps1 -Remove
```

This deletes only the Kakshya startup shortcut, **not** the paired browser profile. Before retiring or reassociating a board, unpair it in Kakshya with the coordinator and securely remove the dedicated Windows/browser profile under the institution's device policy.

The browser command does **not** use Edge's `--kiosk` flag, Chrome Incognito or InPrivate. Those temporary profiles would discard the pairing cookie between launches. App-style fullscreen is **not a hardened lockdown**; for public-access devices, IT must separately manage Windows permissions, physical access and browser policies.

## Day-to-day flow

- Staff starts the room computer; Windows opens Kakshya `/classroom` in the paired profile.
- The board polls for room schedule/launch changes. The coordinator clicks **Launch all today** for eligible scheduled shifts.
- For the first class in a room-day, the room displays the QR or manual opening code automatically. Assigned teacher approves it from their signed-in personal account.
- The teacher selects their name, enters the daily PIN, and teaches with class-shared materials. After a verified Class Memory save, the board returns to the roster.
- After the room's first approval that Nepal-local day, further authorized shifts on that same paired room session can use teacher PINs.
- If Django temporarily goes offline **after the frontend loads**, the board retains the room view, retries the lobby every few seconds, and renews once reachable. Never silently auto-pair, auto-approve QR or log in as a teacher.

## Room session lifetime and security

- The room-only cookie is **HttpOnly, SameSite=Lax**, and Secure outside DEBUG, scoped to `/api/classroom-access/`.
- The browser calls `POST /api/classroom-access/rooms/renew/` with a valid room cookie and CSRF token at board startup, then approximately every 12 hours; transient failures retry after five minutes.
- Django checks the exact bearer-token digest, room enabled state, active institution, room generation, classroom allocation, revocation and current expiry under a transaction before renewal.
- Each successful renewal extends the existing RoomDeviceSession's expiry up to 30 days ahead, but **never beyond 180 days since the original pairing**. Re-pair is required after that hard cap, or earlier if the board is unused/offline for more than 30 days.
- Coordinator room management displays **Re-pair soon** during the final 14 days before the hard deadline. Plan the re-pair after the last class, since issuing a new setup code revokes the current room session.
- It reissues the **same** opaque cookie (rather than rotating the token) and retains the exact session ID; ongoing QR, teacher grants and Class Memory are not rebound or interrupted. The stored token remains a SHA-256 digest.
- It is **not** device attestation. If a browser profile or room cookie is stolen, the thief could attempt to impersonate the board until revocation or expiry. Restrict physical access and browser-profile backups, do not share the profile, and promptly revoke lost devices. Server-side teacher approval and PIN checks still apply.
- No daily teacher PIN, teacher account cookie, password, QR code or room pairing code is stored in the Windows startup shortcut.

## Local verification (Windows CMD)

```bat
git status --short
git pull --ff-only origin feat/classroom-shift-edit-manual-opening-20261109
npm run check
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
```

**Only with a verified, isolated disposable SQLite test configuration:**

```bat
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test classroom_access.test_room_session_renewal classroom_access.test_room_pairing classroom_access.test_room_day_launch --noinput
set "KAKSHYA_DATABASE_BACKEND="
```

Manual acceptance:

1. Windows sign-in starts the board with the correct room; reload and restart preserve pairing.
2. Shut Django down while the React page remains available; observe **Connecting to Kakshya** and automatic recovery after Django restarts. Do not unpair.
3. With valid pairing, renew via normal board startup; check the room's session expiry increased while its ID, token digest and selected class remain unchanged.
4. Launch and approve a first QR; teacher PIN and Class Memory handoff continue to function.
5. Coordinator unpairs the device. The old board must **not** self-renew; it requires a fresh setup code.
6. Simulated expiry and 180-day lifetime tests reject renewal. CSRF-omitted POST is rejected.
7. Open the browser with a different Windows account/profile: pairing must **not** transfer.

Known limitations: no active device heartbeat yet; paired is not the same as online. The launcher runs once at Windows sign-in: if the **browser is force-closed later**, a staff member must reopen the installed shortcut. The localhost development server itself is not automatically started. This installation is not executed remotely by GitHub; it must be run on each real board. No production deployment is authorized.
