# Cross-account browser and staff API regression (#114, #116, #149, #153)

## What is now automatic in CI
The GitHub **Real Browser Smoke** job starts a migrated Django/PostgreSQL backend and Vite, then runs actual Chromium sessions for four isolated accounts: permitted teacher, student, unrelated user and staff operator. Browser API writes are made through `fetch` from the authenticated browser tab so cookie-session authentication and CSRF apply; accounts do not share cookies or local storage.

- A teacher creates an in-person class; only the teacher and subsequently approved learner can see it.
- Student requests joining; teacher receives a real event; teacher approves; learner receives an approval event.
- Teacher posts a Django announcement; the distinct learner sees identical text/timestamp and an unread notification, while a nonmember gets 403.
- Read receipts survive full page reload and cannot be forged for an unrelated account.
- A resource kept teacher-private is absent from student listings; making it class-visible shares it and delivers a real notification, without disclosing it to nonmembers.
- Teacher starts an in-person session, appends a whiteboard moment and writes ink; learner can read the strokes but cannot create teacher-only boards.
- Stale annotation revision gets HTTP 409, preserving the accepted ink instead of clobbering changes from another tab.
- Teacher ends class; student sees the persisted Class Memory and the live notification disappears.
- Teacher and learner classroom pages render in Chromium at desktop and mobile sizes with screenshot evidence.
- Teacher and outsider accounts are denied reads and writes across staff-only endpoints. Only an authenticated staff operator can change teaching access and observe an actor/target/metadata audit record.

Backend tests for announcements, notifications and staff operations run before browser smoke. Existing anonymous home-page / reduced-viewport smoke checks remain.

## Remaining acceptance work
This advances **#114, #116** (cross-account trust), **#149** (browser end-to-end, whose GitHub issue is currently closed despite broader criteria) and **#153** (staff protections). It does **not** claim full coverage of:
- Real stylus gestures and undo/redo, PDF/PPTX heavy document rendering, screen presentation, rapid multi-tab editing UI
- Full staff screen keyboard/screen-reader tests or every admin mutation path
- Throttling, offline/slow network, 500-response feedback for every private route, and visual/axe snapshot baselines
- Session interruption and permissions under archived, suspended or revoked classes

Test the teacher/student/admin workflows locally before merging. Preserve the in-person classroom product scope. Never treat passing smoke checks alone as proof of all four issue checklists.
