# Classroom coordinator and teacher experience — local review (2026-11-10)

Branch: `feat/classroom-shift-edit-manual-opening-20261109`. This is a **development-only source change**. It has not been merged to main, deployed, or exercised against the user's persistent PostgreSQL. No schema migration was added **by this slice** (the branch already contains unrelated existing classroom migrations that need separate review).

## What changed

### Coordinator

Daily operations default to **Run today's classes** instead of a long page of setup and administrative forms:

1. Select the assigned class and Nepal-local teaching date.
2. See whether teachers are eligible, whether a room has been paired, and whether teaching hours exist. *Paired does not mean currently online*: the current API has no live device heartbeat.
3. Launch the selected scheduled shift directly on an eligible paired room; if several rooms are assigned, explicitly choose which one. Only the backend can authorize launch.
4. Use **Setup & manage** only when necessary. Its controls are now ordered **Room boards → Teaching hours → Teacher PIN readiness**; detailed PIN status is collapsed. Shortcuts scroll to room/schedule controls. Assigning teachers still takes the coordinator to the existing Manage teachers flow.

Safe editing is unchanged: the existing Edit action works only for future, planned shifts. A new **Cancel shift** action now soft-cancels an unopened, future shift, checks the revision and coordinator role, consumes outstanding QR/manual challenges, keeps the shift/period/audit records, and rejects active or already-started shifts. Do not present this as permanent deletion. A cancelled shift's existing label remains reserved by the current unique class/date/label constraint; a replacement shift needs a different label unless a later, separately reviewed restore/rename feature is implemented.

Room removal remains archival, not destructive, and disconnects the board.

### Teacher

On personal **Institution Home**, the primary card is **My PIN for today**:

- **Get my PIN**: authenticated assigned teacher generates a private four-digit code once for the institution-local day.
- **View today's PIN**: if forgotten, the *same* code is revealed again on that teacher's own authenticated account without changing its generation, verifier or classroom claims. It hides automatically after 30 seconds.
- **Replace PIN**: separate explicit action under "PIN lost or seen by someone else?". The old code stops working. Replacement is blocked during an active classroom turn to protect material access and Class Memory writes.

The first-teacher QR/manual-code approval remains an optional, separate card on the teacher's own device, not a prerequisite to obtaining the daily PIN in the morning.

The PIN remains valid for the teacher's other authorized shifts/room boards that day, subject to the existing one-use-per-teacher/shift/board claim. The PIN is never a personal Django login.

## How same-PIN reveal works without a migration

The database stores a keyed HMAC verifier, not plaintext. Since a classroom PIN has exactly 10,000 possible values, the authorized server can compare candidates against **only the current authenticated teacher's issued verifier**, using its independently held PIN pepper. This requires no plaintext storage, schema addition or extra cryptographic key. The reveal operation is **POST** only, with CSRF and a signed-in teacher's active institution/class membership, a separate limit of four attempts per 15 minutes, no-store headers, and an audit event without PIN text. Only a valid unrevoked PIN for the current Nepal-local date may be recovered. No teacher can request another teacher's code through this endpoint.

**Security tradeoff:** A four-digit code is low entropy; possessing a teacher's signed-in account grants visibility of that teacher's PIN, and physical observers can copy PINs off boards. The HMAC protects a database-only theft only while the independent server pepper stays secret. This is *not* a substitute for device approval, rate limiting or trusted physical access.

## Local test commands (Windows CMD)

Before pulling, inspect/preserve uncommitted local files and do **not** use destructive `git clean` or `reset`:

```bat
git status --short
git pull --ff-only origin feat/classroom-shift-edit-manual-opening-20261109
npm run check
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
```

Backend tests **only with verified disposable isolated SQLite test settings**:

```bat
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test classroom_access.test_pin_reveal classroom_access.test_shift_edit_manual_open classroom_access.test_teaching_handoff classroom_access.test_direct_pin_open classroom_access.test_board_memory --noinput
set "KAKSHYA_DATABASE_BACKEND="
```

The repository's normal Django tests can create a test DB, so verify DB configuration and isolation before running. Do not migrate or test against your existing PostgreSQL.

## Browser acceptance

- [ ] Coordinator lands on **Run today's classes** rather than the wall of setup forms.
- [ ] Selecting a class/date shows matching shifts and room readiness. No misleading 'online' claim is made for merely paired boards.
- [ ] Launch directly from the Today view on a class-assigned paired room; QR/manual opening approval and teacher roster still work.
- [ ] **Manage room boards** scrolls to room editing after opening Setup & manage.
- [ ] **Edit teaching hours** reveals the schedule form; wrong dates/classes are not silently assumed.
- [ ] Future planned shift edits and cancellation work; attempting to cancel an opened or started shift is rejected and retains history. Expired QR codes cannot open a cancelled shift.
- [ ] Teacher creates one PIN on Institution Home; the same code works for permitted different shifts/rooms on the same Nepal-local day.
- [ ] Teacher hides, refreshes, and later selects **View today's PIN**: it is the **same code**, with no new issuance.
- [ ] Another user/teacher/coordinator cannot reveal it; repeated reveals are throttled; code is not included in ordinary GET/status requests.
- [ ] **Replace PIN** requires confirmation, invalidates the former code, and refuses to rotate during an active board lesson.
- [ ] Teacher QR approval still works for the first opening, but doesn't require regenerating the personal PIN.
- [ ] Material permissions remain restricted to explicitly shared, class-attached resources; whiteboard and document annotations still commit to Class Memory before handoff.

**Unverified:** actual build, Python suite, real classroom board/browser, and any production impact. No deployment or main merge is authorized.
