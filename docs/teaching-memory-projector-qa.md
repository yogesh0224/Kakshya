# Teaching-workstation memory and projector QA (#75 #76 #78 #82)

## Implemented in this batch
- A presentation-focus transition now sends keyboard focus to **Exit presentation focus**, and restores focus to the **Enter presentation focus** trigger on button/Escape/native browser fullscreen exit. If browser fullscreen is unavailable, the in-app distraction-free layout remains usable.
- Actual Chromium + Django/PostgreSQL regression starts and ends an in-person class with a reference resource, a whiteboard and strokes; it verifies the saved ordered Class Memory snapshot.
- Teacher Past Lessons renders, survives full-page refresh and exposes the **Teach again with these materials** preflight.
- Another class has a separate archive; a learner cannot open teacher-only Past Lessons and an outsider cannot read the saved memory.
- Cross-class reuse copies only a teacher-owned material reference, preserving private visibility across repeated imports. It does not copy whiteboards, writing, moments or the original immutable history.
- New target class sessions start with empty annotations and moments. Presentation focus can be exited with Escape and restores keyboard focus, at laptop and narrow sizes.

## Manual classroom acceptance still needed
These issues are broader than this test slice. Before closing #75/#76/#78/#82:
1. Use a projector or extended Windows desktop to verify fullscreen/Escape, display scaling, instructor-only controls and stylus alignment.
2. Conduct a representative 45-minute in-person lesson with PDF, PPTX, image and whiteboard, rapid transitions, sustained writing, refresh and return to the exact taught moment.
3. Confirm teacher-specific Past Lessons, source-class isolation and safe Teach Again on a physical laptop and a tablet at 200% zoom.
4. Test large/removed source assets, failed backend requests, offline recovery, permission revocation and accessible error messages.
5. Confirm browser screenshots from CI and local Django migrations and tests; no remote media stack dependency.

Do not close #80 stylus quality or #74 overall canvas quality based on this slice; hardware validation is mandatory.
