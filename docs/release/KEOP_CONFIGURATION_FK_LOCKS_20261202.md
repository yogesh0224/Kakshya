# Configuration foreign-key lock-order hardening

Owner reports 679694440d40457c893ce97d1ed45b0ce593200d Docker verified (raw pass log not supplied).

PostgreSQL foreign-key checks can take KEY SHARE locks, including deferred checks on commit. A transaction holding institution while inserting a class reference can conflict with a claim holding FOR UPDATE on the class and waiting for institution. A weekly rule referencing a room has a similar room/institution cycle. Targeted fixes:
- Room creation/assignment/rename with class selection: preauthorize, acquire selected class locks sorted by primary key, then existing room (if applicable), then institution and reauthorize. Name-only changes preserve room -> institution.
- Weekly rule creation/update including future successor: class -> referenced room -> institution -> rule where applicable. Validation remains after authority locks.
- Roster assignment/unassignment: preauthorize, class -> institution, reauthorize, then membership writes. Institution-wide removal retains institution-first for updates to existing membership rows.

Four real PostgreSQL test definitions extend the existing isolated TransactionTestCase suite: class-held vs room creation, class-held vs room reassignment, class-held vs member assignment, room-held vs weekly creation. Separate connection PIDs and pg_blocking_pids prove a wait; holder acquires downstream authority locks before releasing. Bounded lock timeouts make cycles fail. These tests have not been executed. Do not run destructive Django test setup/flush on persistent data or create another DB without owner approval.

Two added frontend tests (9 focused source assertions passed). Expected Docker 700 frontend, 222 standalone Python, Vite. Archive/emergency/entitlement/multi-class transactions, deferred FK interactions and cross-class materialization contention still require runtime review. No global deadlock-freedom claim. No new DB, migration, worktree, branch, dependencies, hosted CI, main merge or deployment.
