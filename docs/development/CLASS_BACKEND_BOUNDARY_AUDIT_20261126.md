# Class backend: personal vs institution teaching audit (26 November 2026)

**Scope:** source review on `feat/institution-school-pilot-flow-20261124`. This is a work-in-progress security audit, not a production certification. No deployment, schema change or data migration is authorized by this document.

## One data model, two authorization paths

| Boundary | Personal / independent class | Institution / school class |
| --- | --- | --- |
| Ownership | `Classroom.organization_id IS NULL`; `institution` is only a display label | `Classroom.organization_id` points to `operations.Institution` |
| Creation | `POST /api/classes/`; user requires an enabled entitlement with `personal_class_creation_allowed`; creator receives active teacher membership | `POST /api/institutions/<org>/classes/`; active institution staff creates; assignment is a separate step |
| Teacher authorization | Active class teacher membership and teaching entitlement to start a lesson | Active class teacher membership **and** compatible active institution membership, teaching entitlement, assigned room and shift |
| Student admission | Personal-class request/approval or teacher's explicit membership change; class-code discovery excludes managed classes | Institution staff assigns an institution student to the exact managed class; personal join/membership mutation routes deny managed classes |
| Materials | Original uploads belong to an individual `ResourceAsset.uploaded_by`; `Resource` attaches them to a class; other teachers cannot read the uploader's files | Same original Library and class Resource records; room-board materials are limited to the PIN-verified teacher's class-attached materials; the room cookie is not a personal login |
| Lesson start | `POST /api/classes/<class>/teaching-sessions/` → `start_teaching_session` after independent-class checks | Coordinator room/shift setup → device pairing → class opening QR/manual approval → teacher's daily PIN → `claim_shift_teacher` → native `TeachingSession` with server-owned `board_turn` |
| Lesson writes | Authenticated teacher-owner via `teacher_session_or_403`; revision and annotation conflict checks | Room-/shift-/teacher-/PIN-bound `/api/classroom-access/shifts/<shift>/teaching/memory/` endpoints; no personal session authority |
| Saved outcome | Native `ClassMemory` committed from the teaching session, projected by member visibility | **Same** native `ClassMemory` table; school staff's read-only replay is separately authorized and scoped to the institution |

Primary implementation: `backend/classrooms/models.py`, `backend/classrooms/views.py`, `backend/classrooms/access.py`, `backend/classrooms/institution_views.py`, `backend/teaching/views.py`, `backend/teaching/services.py`, `backend/classroom_access/teaching_services.py`, `backend/classroom_access/board_memory.py`.

## Fixes on this branch

1. **Managed-session personal write bypass (high):** Existing protection blocked personal *start* but `teacher_session_or_403`, used for stage, whiteboard, ink and ending, checked only the presence of `board_turn`. A legacy/malformed institution TeachingSession without that marker could be changed or ended using the personal endpoint by the teacher. The helper now rejects all institution-owned session mutations, independently of the marker. Approved shared-board and interrupted-board recovery routes remain separate.
2. **Forged board authority marker (medium/high availability):** Personal `PATCH .../state/` accepted arbitrary `current_stage`, including the server-owned `board_turn` field. This could make an independent teacher's own session behave as if it belonged to a board and block subsequent editing/Finish. The endpoint now rejects the field even if false or null; the room service still writes it directly after verified PIN and pairing.

Regression coverage added to `backend/teaching/test_institution_personal_session_boundary.py`: managed session with marker, managed session without marker, personal marker forgery, personal legitimate update and Finish, plus independent-vs-managed creation with the same display `institution` label. These tests are committed but not yet executed in a Django runtime.

## Additional findings — not yet fixed

1. **Revocation during unsaved board teaching (high, mitigated on three roster endpoints):** School-level staff removal, per-class unassignment, and platform-admin institution teacher removal now return `409 unfinished_board_lesson` when that teacher has an active native board turn in the affected scope. This protects an overdue/disconnected lesson regardless of schedule window, pending the teacher's normal Finish or authorized checkpoint recovery. See `backend/classrooms/test_board_turn_revocation.py`. **Remaining:** review global account/entitlement suspension, concurrent writer/revocation behavior, and an audited emergency removal procedure. Do not block emergency account security actions without deciding how Class Memory is preserved.
2. **Legacy manager PIN-role mismatch (medium):** `institution_role_allows_class_role` accepts an institution `MANAGER` as a class teacher, and the institution teacher workspace can include staff managers; `PersonalDailyTeacherPinView._assigned` and `issue_teacher_daily_pin` only allow TEACHER/OWNER/COORDINATOR. A legitimately assigned legacy manager may be unable to obtain a daily PIN. Decide whether managers can teach, then align all eligibility checks and test both denial and grant.
3. **Existing active managed sessions without a board marker:** New personal-write protection fails closed. If such sessions exist in a migrated database, explicitly inspect and resolve them through an audited administrative recovery procedure. Do not re-enable unrestricted personal completion as a convenience.
4. **Roster display-count alignment:** `ClassListCreateView` counts active `ClassMembership` students before filtering institution membership, while institution class listings apply both. Verify counts stay consistent after an institution student is suspended/removed.

## Board-turn revocation patch — 26 November 2026

- `backend/classrooms/institution_views.py` provides a scoped native-session check. It detects `TeachingSession(status=active, current_stage containing board_turn)` by institution, teacher and optionally classroom; it does not depend on shift end time or a still-online device.
- Both institution owner/coordinator removal routes check before changing role/membership or revoking teacher PINs. `backend/operations/billing_views.py` enforces the same rule for platform-admin teacher removal.
- A successful **native ClassMemory commit** ends the session and permits subsequent roster removal; unrelated teachers and students are unaffected. Ten isolated API test cases cover rejection and allowed paths.
- This is a **deferral of planned roster revocation**, not an emergency account-suspension feature. An emergency/security incident may require immediate disablement and separately audited recovery. That workflow remains to be designed and tested.

## Verification / release gates

- Static source-contract check for the new boundary passed **12/12**, but it is not a substitute for integration tests.
- Run `python backend/manage.py test teaching.test_institution_personal_session_boundary teaching.tests` against Django's **isolated disposable test database**.
- Run `python backend/manage.py test classroom_access.test_room_presence` and existing classroom-access tests in an isolated environment with reviewed flags/schema.
- Verify `npm run check`, then browser and physical-board QR → PIN → lesson → Class Memory end-to-end tests.
- GitHub workflow status must be green and diagnostic logs reviewed. As of this audit, recent GitHub workflow runs reported failures and log retrieval was unavailable; no success is claimed.
- Keep PR #349 draft, `main` unchanged, and **do not** enable migrations or production changes from this audit.
