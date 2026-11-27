# Phase 3B — Today operations
Follow-up to Phase 3A on draft PR #358. Room redesign remains awaiting owner local acceptance; Phase 1 router and draft acceptance also pending.

The server day launch preview covers planned shifts, not all lessons, live classes or history. The Today workspace is now independent of selected-class loading; its verified empty message refers only to planned openings. Selected-class actions have independent loading/error/retry. The plan validates Nepal date and response shape and fences stale reads. Bulk preparation uses a synchronous lock and server-confirmed counts; teacher approval still required. Developer commands removed from user-facing errors. No backend/API/deployment changes.

Acceptance: verify Today while selected-class GET fails, no classes, empty plan, malformed/wrong-day plan, mixed manual/auto/prepared/blocked rows, failed bulk preparation, partial success reasons, repeated click, selected class retry, room and PIN readiness, date rollover, and existing schedule/board handoff. Full npm check and browser testing pending. No merge without explicit owner approval.
