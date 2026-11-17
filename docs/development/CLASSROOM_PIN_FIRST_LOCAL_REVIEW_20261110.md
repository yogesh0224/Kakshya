# Classroom starts with a teacher PIN — local acceptance (Nov 10)

**Branch:** `feat/classroom-shift-edit-manual-opening-20261109`  
**Status:** experimental; GitHub development branch only. No merges, deployment, settings change, schema migration or production database write.

## Why this changed

The prior daily ceremony was: room already paired → generate a 90-second opening QR → teacher scans on another device (or enters a 12-character code) → signs in and approves → returns to the board → chooses their name → enters a daily four-digit PIN → teaching starts. This adds unnecessary multi-device steps for an ordinary lesson.

The QR is **not itself a daily teacher credential**: it is a temporary one-time shift-opening approval. The teacher's four-digit PIN is institution/teacher/day scoped. Kakshya was conflating two separate authorizations in one everyday user journey.

## New default: paired physical room

Coordinator (one-time / occasional):
- Assign active teachers to a class and the class to a physical room; define teaching hours.
- Pair the room board **once** using a one-time room setup code. This is not the teacher's PIN.
- Manage timetable and rooms as needed; no daily QR issuance ceremony.

Teacher (once per day, personal authenticated Institution Home):
- Press **Get my PIN** to generate a private four-digit daily PIN. Keep it private; repeat use within the same class/room/day is still restricted. **Replace PIN** rotates an issued PIN.
- On the paired smartboard `/classroom`, select the assigned class if several classes share the room.
- Select their own name, enter that PIN, and press **Start teaching**.
- The backend checks the room cookie, active class assignment, local scheduled shift window, daily PIN validity/generation, other room teaching claims, and bounded attempts. The shift is atomically opened and a native `TeachingSession` is started. This **does not** log a personal account into the board. Only that teacher's class-attached materials and session annotations are accessible.
- Press **Finish & hand over** to commit Class Memory before the board switches teachers. The next assigned teacher uses *their own* daily PIN without another QR ceremony.

## QR still exists only when truly necessary

- A planned shift accessed from a **legacy class-account board**, not a paired physical room, keeps its personally authenticated QR/manual opening approval.
- Moving an **already-open** shift to a different board/browser session still requires one-time QR/manual approval from an assigned teacher. Unfinished lessons block transfer; they cannot be stolen with a four-digit PIN.
- On personal Institution Home, **Other board actions · Transfer a shift or use a legacy class board** is collapsed by default.
- On a paired room waiting for the start time, show **Next class**, not an early QR prompt.

## Security and residual risks

Four digits are low entropy. This change reduces authentication friction but does not prove that the person standing at the board is the actual teacher: an observer who learns a PIN and has physical or valid paired-board access could start that teacher's class. The service therefore restricts initial PIN attempts to at most 5 per 15 minutes and 12 per day per shift/room session, on top of board and IP limits; active teaching turns retain the existing persistent PIN lockout. **Shared Redis cache is mandatory outside DEBUG.** Those are mitigations, not strong identity assurance.

- Wrong initial PIN does **not** activate the shift, consume the teacher's claim, create a session or bind the class to an attacking room.
- Successful PIN first-start consumes any outstanding old shift QR; it cannot be used later to transfer the finished shift.
- `activated_by` stays null on a PIN-only first-open: it was **not** approved through an authenticated personal Django session. The classroom audit distinguishes this event as a PIN claim.
- PIN-only open is available **only on valid paired physical room boards**, on the assigned institution-local date and **at or after** the shift start time. The legacy class-login path does not gain this shortcut.
- No new permission to list personal Library, read another teacher's files or another class, upload/delete resources, or bypass native Class Memory save checks.

## Windows local verification

Use a **clean working tree** or preserve local edits before pulling. Nothing should run against a persistent PostgreSQL database.

```bat
git status --short
git fetch origin
git pull --ff-only origin feat/classroom-shift-edit-manual-opening-20261109
npm run check
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
```

Run Django behavioral tests **only after confirming the selected SQLite database is disposable and isolated**:

```bat
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test classroom_access.test_direct_pin_open classroom_access.test_teaching_handoff classroom_access.test_idle_board_transfer classroom_access.test_board_memory classroom_access.test_board_materials --noinput
set "KAKSHYA_DATABASE_BACKEND="
```

No `migrate` is required for this code slice. If local database schema is missing, prepare **a separate disposable development database** through an explicitly approved setup, never the existing PostgreSQL.

## Manual device acceptance

- [ ] Brand-new paired room shows an upcoming class, then at scheduled start presents assigned teachers and PIN entry **without QR or phone approval**.
- [ ] Teacher generates own PIN on their personally signed-in Institution Home. Their PIN is not shown to coordinators or students.
- [ ] Correct PIN opens planned shift and immediately shows the original teaching workspace, that teacher's class materials, and functional Class Memory checkpoints.
- [ ] Wrong PIN does not open a class; repeated wrong PINs trigger a 429 lockout. The correct PIN cannot bypass a live lockout.
- [ ] An unassigned teacher, an unpaired device, an old revoked room cookie, and a legacy class login cannot start a planned shift directly.
- [ ] Two classes with overlapping time windows show an explicit class choice; do not silently use the wrong class.
- [ ] Session handoff saves the first teacher's Class Memory and clears their private class materials before the next teacher starts.
- [ ] Repeat attempt by the same teacher/class/room/day remains blocked; another assigned teacher with their own PIN can teach.
- [ ] Old QR/manual codes generated before a successful PIN opening are unusable afterward.
- [ ] Re-pairing a previously opened room prompts **explicit transfer approval** with the actual target room name; daily PIN alone cannot hijack it.
- [ ] Early and expired shifts cannot be started using a PIN.
- [ ] Legacy class-account QR/manual-code flow still works.
- [ ] If the browser is refreshed mid-teaching, only server-acknowledged ink is recovered; unsaved work is never falsely marked Saved.

**Not claimed:** complete tests passed, safe on a live PostgreSQL schema, payment-grade identity authentication, or production readiness. The local Windows build, Django test output, and actual smartboard/phone test are acceptance gates.
