# In-person Classroom: current MVP focus

## Release decision

Kakshya will concentrate on the **In classroom** teaching mode while Online
and Hybrid live-audio reliability is unresolved. On the teaching preflight,
Online and Hybrid remain visible as **Coming soon**, but are disabled for
starting new sessions. The default for every new session is **classroom**,
even when a teacher's last session was Online or Hybrid.

The existing remote teaching implementations, Django mode values, and historical
Class Memory records remain intact. This is a **product/UI start gate**; it does
not remove the backend mode API or rewrite previously created sessions.
In-person means teacher and learners are physically together. It does **not**
guarantee the entire web app works without Internet; cached/offline resource
availability must be tested separately.

## Acceptance criteria

- [ ] Teacher signs in and opens a class's **Start teaching** page.
- [ ] **In classroom** is selected by default; Online and Hybrid show
      **Coming soon**, are disabled, and cannot be started from the preflight.
- [ ] Starting an in-person class does **not** request microphone or camera
      permissions; no media provider keys or room tokens are required.
- [ ] Start a class with an uploaded PDF or PPTX. Switch between materials
      and pages/slides without clipped content or lost teaching state.
- [ ] Annotate slides/PDFs, erase, undo/redo and switch to/from a whiteboard.
- [ ] End teaching, confirm Class Memory was saved, and reopen it to verify
      the presented materials and teaching marks are available.
- [ ] Reload and resume a valid in-person session without duplicating it.
- [ ] An older active remote session is not silently relabeled as in-person.
- [ ] Historical Online/Hybrid session metadata and existing memories still
      render correctly (no migrations or deletion).
- [ ] Frontend `npm run check` and backend tests pass on CI.
- [ ] Check responsive teaching desk layout at desktop and narrow widths.

## Deferred: Online and Hybrid

Continue to keep LiveKit experiments on existing draft branches; do not ship
unverified audio transport as a core classroom dependency. After the in-person
MVP acceptance list is stable, validate a **standalone, cross-device** media
prototype with teacher audio, student listen-only mode, participant permission
changes, reconnect, and screen sharing before re-enabling these modes.

## Local Windows CMD quick test

```bat
cd /d C:\Users\PC\Desktop\Kakshya
git fetch origin
git switch -c test-in-person-mvp origin/focus/in-person-classroom-mvp
npm ci
npm run check
npm run dev
```

In a separate CMD window (with backend dependencies already installed):

```bat
cd /d C:\Users\PC\Desktop\Kakshya\backend
call .venv\Scripts\activate.bat
set "KAKSHYA_DATABASE_BACKEND=sqlite"
python manage.py migrate
python manage.py runserver 127.0.0.1:8000
```

Do not merge this draft until the in-person acceptance list has been tested
locally. Back up `backend/db.sqlite3` before running migrations if it
contains important development data.
