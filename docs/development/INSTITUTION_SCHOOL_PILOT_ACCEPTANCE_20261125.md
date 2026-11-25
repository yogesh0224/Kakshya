# School / institution classroom pilot — local acceptance

**Branch:** `feat/institution-school-pilot-flow-20261124`
**Scope:** Schools and institutions share one managed-class workflow. Personal classes remain unchanged; the backend rejects personal session starts for institution-managed classes.
**Status:** For local device review only. Not merged or hardware-verified. No deployment or migration is authorized here.

## Set up before class

1. Verify exact deployed frontend/backend revision, schema, classroom flags, Redis and restorable backup. Stop on API 404/500 or mismatch.
2. Owner/coordinator: **Institutions → Classes → Add class**. Don't use personal **Create a class**.
3. Add or invite a teacher, then **Assign person** to that class. Assign one test student. Confirm teacher eligibility.
4. Teacher: **Institution Home → My classes → Add materials**. Upload PDF/PPTX directly to the class. Files also enter My Library. **Present during class** is the default; choose **Share with students** explicitly when needed.
5. Coordinator: **Classrooms → Rooms & boards → Add room**. Assign the class. On the **dedicated board device**, open `/classroom` in its separate browser profile. Enter or paste the one-use setup code within **10 minutes**. Display groups are spacing only; capitals matter. Confirm its room label, then check coordinator status: **Online now** only after a valid board heartbeat (within **75 seconds**). **Paired** means authorized, not connected.
6. Coordinator: set **November 25, 2026** teaching hours in Nepal time. For one-off teaching use **Today → Manage one class → Add one-off class** (opens the form directly). For recurring lessons use **Set weekly timetable**. Verify teacher, room and times. Launch manual shifts in **Today → Ready for manual launch**. Eligible weekly classes auto-prepare. Multiple paired boards require explicit selection.
7. Teacher: in **Institution Home** on a personal phone/account, select **Get my PIN**. The PIN is four digits, not a pairing or QR opening code.
8. Dry-run on the board: first opening QR/manual code, teacher approval, teacher name + PIN, PDF/PPTX, whiteboard, server-confirmed save, **Finish & hand over**.
9. From the assigned test student account, open completed Class Memory. Verify lesson order, ink and resource access.

## Secure board presence check

- On the paired physical board, keep the room page visible. It reports presence every 20 seconds; the coordinator refreshes room status every 30 seconds.
- Coordinator should see **Online · board reporting**. Hide, suspend, disconnect, or close the board, then verify that it becomes **Offline · no recent heartbeat** after 75 seconds plus the coordinator refresh interval. The status is observational only, never permission to start a lesson.
- On Redis/cache outage, status must be **Paired · connection not verified**, not falsely Online. For production, classroom lobby requires `KAKSHYA_REDIS_URL`.
- Re-issue a room code only outside lessons: it revokes the previous paired board. The old board must not be able to report online; its new pairing starts as unverified.
- Verify the heartbeat is a CSRF-protected POST using the restricted HttpOnly room cookie. Teacher PINs, personal account cookies, Class Memory data, and pairing codes must not appear in the presence API response.
- A board opened in the coordinator's own browser is not a correct pairing test. Never transmit a setup credential in query parameters, short links, screenshots, logs, or QR URLs.

## Timing and code boundaries

| Step | Credential | Purpose |
| --- | --- | --- |
| Pair room | One-use room setup code (10 minutes) | Persistent device/room link |
| First opening | Board QR or manual opening code | Approve correct room and shift |
| Teacher turn | Personal daily four-digit PIN | Start assigned teaching in an open shift |

An eligible recurring slot shows its opening QR **5 minutes before first period**. A coordinator-launched one-off slot permits approval **15 minutes early**. Teaching still follows the shift window.

## Observe in class

- Teacher finds class and PIN without help.
- Phone approval shows correct room/class/time.
- Board shows only the current teacher's eligible class-attached materials.
- Page switches, writing and whiteboards retain the right content.
- **Saving** becomes **Saved** after backend confirmation.
- Handover requires a saved Class Memory receipt.
- Second teacher starts without seeing private files.
- Student reopens the saved lesson.

Record failures, exact error, device/browser, screenshot and teacher hesitation. Avoid destructive drills with students present.

## Stop conditions

- **Backend unavailable/feature disabled:** don't bypass it with legacy class login.
- **Board shows no lesson:** check Nepal date, class/room allocation and timetable. With multiple paired rooms, explicitly choose the correct board before launching.
- **No PDF/PPTX:** check uploader, class attachment and sharing visibility.
- **Save failed:** keep board open, retry, do not hand over. Recovery can only use the last acknowledged checkpoint.
- **Schema mismatch:** stop, inspect backup and migration history. Never `flush`, `--fake` or run tests against persistent production PostgreSQL.

## Local review

```powershell
git status --short
git fetch origin
git switch feat/institution-school-pilot-flow-20261124
git rev-parse --short HEAD
python scripts/classroom_local_doctor.py --check-schema
python backend/manage.py check
python backend/manage.py migrate --check
npm run check
python backend/manage.py test teaching.test_institution_personal_session_boundary classroom_access.test_room_presence
```

Run the Django test only against an isolated disposable test database; never pilot/production data. The doctor reads local Django settings, not a remote server. These commands do not apply migrations. Check that your working tree is clean before switching branches; don't discard uncommitted changes. Use a disposable database for Django integration tests.

**Merge gate:** Owner reviews this branch on the physical classroom board and confirms saving/data behavior. Leave the PR draft until then.
