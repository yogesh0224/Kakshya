# Lock-order scope review — follow-up

This is a source audit, not a PostgreSQL execution result. Candidate base adc980406d49dfcefb90352750ff4b683da45917.

Observed explicit row-lock sequences:
- PIN claims and board saves/finish receipt: class -> shift -> teaching state -> room or legacy lobby -> institution -> native lesson. Fresh authorization after authority locks.
- Personal interrupted recovery: class -> shift -> state -> room -> institution -> lesson; legacy lobby lock and refresh were missing. Added the equivalent legacy lock and post-lock institution/account recheck. Current board usability now checks the exact room or legacy-null PIN proof, current school date and class association. This avoids treating an unrelated room proof as a live original turn.
- Weekly create/update/date-change/skip/restore: class -> institution -> rule -> dated shift (where applicable). Materializer: class -> nonblocking rule -> dated create. W09 and batch corrected the identified explicit class/rule inversion.
- Legacy shift update/cancel: class -> shift, now use post-lock decision time; legacy period create now acquires class before shift, avoiding an explicit shift-held/class-FK inversion during audit insertion. Creation rechecks class/authority after the class lock.
- Existing-room mutations: room -> institution; room creation and membership operations may start with institution, then add foreign-key associations. PostgreSQL FK KEY SHARE vs FOR UPDATE conflicts, deferred FK enforcement, staff emergency operations, class archive and other multi-class interactions still require a full lock graph and real two-connection acceptance. No claim of global deadlock freedom. Avoid speculative broad lock-type changes without runtime evidence.
- No new schema or data store. Real concurrency, rollback, timeout, revocation and restart acceptance still pending under owner's no-new-database constraint.

Two additional frontend source tests and one Django test definition added; 12 focused assertions passed. Expected 698 frontend and 222 standalone Python for combined candidate. Django/PG tests not executed. No CI dispatch, merge, deployment or new branch.
