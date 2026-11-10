> **Updated November 10:** The normal paired-room daily QR opening described in earlier reviews has been replaced by **teacher name + daily PIN on the already paired board**. QR/manual approval is now an exceptional legacy-board or board-transfer operation. See [PIN-first classroom acceptance](CLASSROOM_PIN_FIRST_LOCAL_REVIEW_20261110.md). This earlier document is retained as a historical implementation review.

# Restricted classboard: teacher's own class materials via daily PIN

> **Superseded persistence note (November 9):** The same development branch
> now contains native Django TeachingSession checkpoints, Class Memory
> finalization and authenticated interrupted-lesson recovery. Refer to
> [CLASSROOM_BOARD_CLASS_MEMORY_LOCAL_REVIEW_20261109.md](CLASSROOM_BOARD_CLASS_MEMORY_LOCAL_REVIEW_20261109.md).
> The older statements below about ephemeral ink describe an earlier milestone.


Branch: `feat/classroom-shift-edit-manual-opening-20261109`  
Acceptance: **local only**. No main merge, no deploy, no new schema migration or persistent-DB change in this slice.

## Product correction

The earlier /classroom PIN-only board used the old presentation shell but could not present any teacher-uploaded class files. That is a blocking product gap. The intended teaching journey is:

1. Coordinator assigns a teacher to an active institution class, and teacher attaches PDFs, PPTX, images or links to **that class** in the existing personal workspace.
2. Coordinator has opened a shift; an authorized teacher has approved its QR/manual opening code.
3. The current teacher selects their name and enters their private 4-digit Nepal-local daily PIN on the paired or legacy class board. The server verifies PIN, eligibility, shift, board and class.
4. During that active turn, /classroom shows **only materials whose class Resource and linked Library asset both belong to that teacher**, in that exact allocated class. Class resource visibility may include teacher-private, present-only and class-visible; all are restricted by teacher upload ownership and active board session.
5. The existing Kakshya document renderer presents PDFs, rendered/PPTX slides, images and teacher links. The board can annotate the slide and use the normal teaching tools.
6. Handoff ends that teacher's turn; subsequent file/preview requests are denied. PIN rotation/revocation, class teacher removal, room re-pair/revocation or shift expiry also stop new material reads.

## Security boundary — tradeoffs

The personal Django session is NEVER handed to the board. Four-digit PIN plus a board cookie remains a lower-assurance credential and is susceptible to observation or disclosure. It now authorizes **read-only classroom presentation** of the current teacher's class-attached resources, including teacher-private resources *in that class*. It does NOT authorize My Library enumeration, a different teacher's files, another class, uploads, deletes, sharing rules, profile data, or Django teaching-session writes.

All five new endpoints reauthorize on every request:

- `GET /api/classroom-access/shifts/<shift_id>/teaching/materials/`
- `GET /api/classroom-access/shifts/<shift_id>/teaching/materials/<resource_id>/preview/`
- `GET /api/classroom-access/shifts/<shift_id>/teaching/materials/<resource_id>/file/`
- `GET /api/classroom-access/shifts/<shift_id>/teaching/materials/<resource_id>/rendered/`
- `GET /api/classroom-access/shifts/<shift_id>/teaching/materials/<resource_id>/pptx-media/?path=...`

The backend checks both ClassMembership eligibility and exact dual ownership (Resource.uploaded_by and asset.uploaded_by). It checks current turn, room/class cookie binding, PIN generation and institutional date/shift window, and uses no-store responses. Board preview payloads rewrite the normal personal-account file/media URLs to these restricted endpoints. The PDF loader allowlist admits only exact same-origin URLs and namespaces its in-memory cache per teaching turn. Its cached bytes are discarded on handoff/revocation where possible.

**No browser UI or read-only endpoint is DRM.** Once a document is visible on a public board, students could photograph it, and a malicious browser user can save/view already received bytes. Four-digit PINs can be shoulder-surfed. Future higher-assurance personal-phone-approved material grants remain recommended for genuinely confidential documents. The product owner must explicitly accept this tradeoff before production.

## Known incomplete behavior — DO NOT OVERSTATE

- Classroom slide annotations and whiteboard ink remain in browser memory only, **not saved to Class Memory**. Explicit *Not saved* status and handoff warning remain.
- The daily PIN is still one successful teacher/class/room/day claim; legitimate repeat teaching / accidental handoff recovery needs separate lifecycle work.
- The room board no longer has an ordinary teacher account session and cannot independently edit/upload new materials. Teachers attach materials in their personal workspace first.
- An offline/revoked board may continue displaying pixels already rendered; the backend denies further requests when authorization is no longer valid, and the frontend rechecks the material list every 15 seconds.
- New code has been committed but **the complete local build, backend tests, and real smartboard/phone acceptance must be run by the owner**. Read-only source review does not prove working end-to-end.

## Local testing on Windows CMD

Check your worktree is clean before pulling; do not reset uncommitted work.

```bat
git status --short
git fetch origin
git pull --ff-only origin feat/classroom-shift-edit-manual-opening-20261109
npm ci
npm run check
python backend\manage.py check
python backend\manage.py makemigrations --check --dry-run
```

With **disposable isolated SQLite test DB only**, after verifying no important SQLite file is targeted:

```bat
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python backend\manage.py test classroom_access.test_board_materials classroom_access.test_teaching_handoff classroom_access.test_shift_edit_manual_open --noinput
set "KAKSHYA_DATABASE_BACKEND="
```

Do not run migrations or tests against the existing persistent PostgreSQL. The new tests write uploaded bytes only to a disposable temporary directory and Django's isolated test DB.

## Real-device acceptance (separate development fixture data)

- [ ] Teacher A has two class Resource attachments (PDF and PPTX) and Teacher B has their own files in the same class. Teacher A's PIN shows only Teacher A's class attachments.
- [ ] Add a class link and image. All four types open through /classroom, and the original personal teaching desk remains unchanged.
- [ ] Teacher A's PDF pages and PPTX slides navigate, zoom and annotate with the same UI as /classes/<id>/live.
- [ ] Nonattached Library resources and Teacher B's uploads never appear.
- [ ] Teacher A's file uploaded to another class never appears when teaching this class.
- [ ] A valid PIN on a properly opened/paired board lists the owner files; an unopened shift/unknown PIN does not.
- [ ] An unauthenticated device and ordinary URL to /api/resources/<id>/file/ cannot obtain teacher files without personal credentials.
- [ ] Finish and hand over; the previous teacher's materials disappear and their URLs return forbidden.
- [ ] Rotate/revoke Teacher A's PIN during a test turn; further material requests fail and the board locks the materials view on its revalidation interval.
- [ ] When the board reloads or the shift expires, resource-specific bytes are not accessible through the board API.
- [ ] New whiteboard and resource annotations are still clearly marked **Not saved** and warn on finish, not falsely marked Saved.
- [ ] Check public room display with two actual assigned teachers and failed/slow Wi-Fi.

## Next high-priority slice

Use the existing Django TeachingSession + Class Memory layer for persistent, version-controlled board annotations and recovery, linked to an explicitly bounded teacher/board turn, without granting general personal-account permissions. This slice intentionally does not attempt that larger, schema-sensitive authorization and persistence change.
