> **Updated November 10:** The normal paired-room daily QR opening described in earlier reviews has been replaced by **teacher name + daily PIN on the already paired board**. QR/manual approval is now an exceptional legacy-board or board-transfer operation. See [PIN-first classroom acceptance](CLASSROOM_PIN_FIRST_LOCAL_REVIEW_20261110.md). This earlier document is retained as a historical implementation review.

# Shared class board — reuse original classroom teaching controls

> **Update (November 9):** The newer
> [PIN-scoped class materials review](CLASSROOM_PIN_SCOPED_MATERIALS_LOCAL_REVIEW_20261109.md)
> supersedes this document's statements that the shared board cannot open
> class-attached teacher materials. The current branch now includes restricted
> read-only PDFs, PPTX slides, images and links owned by the active PIN teacher
> and attached to the allocated class. Annotation persistence and Class Memory
> saving are **still not implemented** for the shared-board turn.


Branch: `feat/classroom-shift-edit-manual-opening-20261109`  
Status: **Local UI acceptance only; not merged; not deployed.**

## Why the old screen and paired board looked different

- Independent / personal teaching: `/classes/<classId>/live` runs `LiveTeachingPage.jsx` with a personally authenticated teacher and Django TeachingSession. It has materials, PDFs/PPTX/slides, annotations, whiteboards, saving and Class Memory.
- Restricted institution room: `/classroom` used `ClassBoardDayView` + `BoardWhiteboard`, a separate temporary canvas launched from a four-digit daily PIN. It has **no** teacher Library or save permission. The screenshot comparison revealed two divergent teaching interfaces.

## What this local revision actually changes

The restricted room board now mounts `SharedBoardTeachingDesk.jsx`, which uses the **same named React components** exported from `LiveTeachingPage.jsx`:

- `LiveTopBar` (class badge, board toggle, materials, shortcut, fullscreen and timer);
- `DeskRail` (whiteboard sheet list; no personal materials);
- `PresenterToolbar` (pointer, pen, highlighter, eraser, pen style, background selection, undo/redo, clear, and sheets);
- `WhiteboardStage` and `AnnotationLayer` (same digitizer/palm-rejection and stroke rendering engine).

The board takes up the entire viewport just like the original live page. It retains the existing restricted class/room cookie and PIN handoff authorization; no personal Django user is impersonated. The board-only annotations remain in browser memory. A prominent **Not saved / Board-only preview** label must remain visible; the green Saved badge is not used.

This change **does not yet provide the full original live experience**: class-specific PDFs, PPTX presentation, teacher materials, persisted annotations, Class Memory and durable session restoration still require a separate personal-phone-approved, class/room/teacher/turn-scoped authorization and Django integration. Reusing a UI component is not an authorization grant.

The former `BoardWhiteboard.jsx` file is left unchanged for now; it is no longer mounted as the room's active teaching stage.

## Local acceptance

Run on the current feature branch, without modifying the persistent database:

```bat
git status --short
git fetch origin
git pull --ff-only origin feat/classroom-shift-edit-manual-opening-20261109
npm ci
npm run check
python backend\manage.py check
```

Follow the existing classroom doctor guide for read-only backend checks. Database tests must run only against an isolated disposable test database.

Verify using an existing **local development test setup** (no production account or production records):

- [ ] The PIN handoff leads to a screen filling the entire browser viewport, with the same top teaching bar as the original.
- [ ] Pen/touch/mouse ink, pointer indicator, eraser, highlighter, color and size settings behave like the original live board.
- [ ] Undo and redo restore the expected strokes; Clear asks before deleting ink.
- [ ] New sheet, Previous/Next, light/dark backgrounds and Materials sidebar work.
- [ ] Keyboard shortcuts work for whiteboard-only actions. Presentation/material shortcuts do not grant access.
- [ ] Fullscreen works where the browser supports it; Esc returns to the normal window.
- [ ] **Not saved** warning is visible. There must never be a green **Saved** badge on the temporary board.
- [ ] Private material previews, file URLs, teacher account, and Class Memory APIs are inaccessible from board-only credentials.
- [ ] Refresh and handoff still discard temporary sheets and revoke the board-only active turn; do not mistake this for persisted Class Memory.
- [ ] Normal personal `/classes/<classId>/live` still has its own full presentation and saving features.
- [ ] Room logout / class switching and multiple class rosters remain unchanged.

## Next architectural slice for *genuine full feature parity*

1. Authenticated teacher on a separate personal phone selects **specific approved lesson materials** and approves that physical room/shift/turn. The daily four-digit board PIN must **never** authorize private assets or Django user identity.
2. Backend issues a revocable scoped board presentation grant. Resource fetches return only explicitly approved class materials, and a stolen room cookie cannot enumerate a teacher's library. Grant must expire on handoff/room unpair/teacher removal and have room/turn binding.
3. Connect the shared board to the existing Django TeachingSession lifecycle, with exact owner, class, session, revision, and Class Memory rules; do not create an inconsistent parallel lesson store.
4. Preserve the original `PresenterToolbar`, `ResourceDocumentSurface`, `PresentationWorkspace`, annotation revision/undo/redo behavior and proper safe save acknowledgment. Never show **Saved** before confirmation.
5. Verify concurrent updates, stale board cookies, shared-device leakage, lesson recovery, close/expiry/handoff and real mouse/pen/low-bandwidth acceptance. Do not deploy or merge until local manual acceptance is complete.

This slice intentionally changes *reused visual/ink components*, not permission semantics.
