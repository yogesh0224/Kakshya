# Daily teaching board access

An entitled teacher can open Daily board PIN from Home, a personal class, or an institution teacher workspace. The 12-digit PIN is reusable on the Nepal-local date. Replacement invalidates the previous portable PIN for new claims without terminating existing board sessions.

For a personal class, enter its class code and the daily PIN at /board. The class code identifies the class; the PIN and current teacher membership authorize access. The user's signed-in home device can start teaching directly without the board PIN. The existing classroom-mode teaching engine is used; this change does not enable the unreleased online/hybrid conferencing engine.

For institutions, the first opening on a paired room still requires an assigned teacher's QR or manual approval. The daily PIN works across institutions where the teacher is eligible and has a non-revoked scoped daily record. Later prepared openings on the same paired room use the existing room/day approval. Legacy institution-specific four-digit PINs remain supported.

Automatically prepared recurring routines offer QR ten minutes before the first period. A valid eligible teacher can start up to ten minutes before a period, including a subsequent lesson if the previous board turn is saved. Manual one-off coordinator launches retain their existing fifteen-minute QR window. Re-entry is available through the scheduled period end and creates a new teaching session, preserving any earlier saved Class Memory. An ongoing turn is not ended by the timetable; materials and ordinary checkpoints remain available until explicit finish, access revocation, or board credential expiry. The previous turn must finish before another teacher takes the board. Personal board credentials have a 24-hour safety lifetime independent of the schedule.

Deploy the backend migration 0011_portableteacherpin and updated frontend together. The previous class-specific one-time board pass API remains supported for old clients. No daily PIN grants access to a personal account or unrelated/private materials.
