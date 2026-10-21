# Classroom performance and reliability checks

This batch builds on the main branch rather than merging stacked draft PR #67 (dependent on unmerged remote-media PR #66).

## What changed
- Concurrent GETs for the **same signed-in account + classroom + endpoint** are coalesced while pending. Errors and successes are **not cached** across polls. New sessions, access revocations and stage revisions are checked again next time.
- Student live status refreshes every 5 seconds in a visible tab; student class page live checks every 12 seconds, notebook/announcements 30 seconds and materials 45 seconds. Each loop pauses when `document.hidden` and prevents overlap. Student presence no longer publishes while hidden. The existing server authorization gates remain unchanged.
- Anonymous, privacy-safe browser Performance marks: `kakshya:active-session-request:ok`, `kakshya:class-memories-request:ok`, `kakshya:class-materials-request:ok`, `kakshya:student-class-ready:ok`, `kakshya:student-stage-ready:ok` (or `error`). The measurements store only duration and success—not classroom IDs, names or learner data. Inspect with the browser Performance panel, or import `getClassroomTimingSummary` from `src/lib/classroomPerformance.js` in frontend tests. These are internal diagnostics, **not** a claim of independently measured speed improvements.

## Manual QA and reproducible timing observations
1. Test two real Django accounts. Capture Network requests opening a student class and following an in-person stage. Trigger simultaneous class panels; verify only one active in-flight GET per class/account/endpoint and no skipped later updates.
2. Repeat at 390px desktop/phone, Chrome DevTools Slow 3G and offline/403/404. Check loading, honest unavailable states, Retry, and that teacher PDF/slide/ink changes continue to appear.
3. Open three tabs for the same student and hide two. On hidden tabs, polling stops; returning to foreground verifies the latest stage and Class Memory. Do not confuse independent tabs with requests inside a single tab.
4. Inspect generic `kakshya:` Performance marks and record p50/p95 locally. Compare same machine/network before and after; no numerical improvement is claimed without recorded samples.
5. Verify role transitions: a pending teacher sees no Create or Start link; revoked/paused access remains restricted, and backend outages show Retry rather than cached approval.

No Django migrations, ink serializer changes, or public/signed-in homepage design changes. Branch #67 should stay draft until its own underlying media dependencies are resolved.
