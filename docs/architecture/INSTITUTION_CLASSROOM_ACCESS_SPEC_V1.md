# Institution Classroom Access — Product, Architecture & Security Specification (v1)

**Status:** Proposed design / implementation planning — **not implemented, merged, or deployed**  
**Date:** 2026-11-07  
**Owner:** Kakshya institutional teaching experience  
**Tracking:** [Issue #310](https://github.com/yogesh0224/Kakshya/issues/310)  
**Dependencies:** [Institution boundaries](./INSTITUTION_BOUNDARIES.md), [Teaching workspace vision](../product/TEACHING_WORKSPACE_VISION.md), [Production security validation](../production/SECURITY_AND_LOCAL_VALIDATION.md)

> **Core rule:** A school class has a portable, restricted **class account/lobby**. Its assigned teachers retain their **personal Kakshya accounts** and get **one institution-scoped daily PIN per teacher**. That same PIN is usable in different assigned classes, but each *scheduled period occurrence* is independently authorized and can be completed only once. No physical board registration is required.

This document records the intended product behavior and a proposed technical design, **not a claim of existing functionality**. Requirements explicitly agreed in the product discussion are identified as *agreed*; security mechanisms, defaults, endpoints and schema proposals require implementation review.

---

## 1. Problem, goals and product boundaries

### Problem

A school/college academic coordinator creates institution-owned classes, assigns several teachers to each class and organizes teaching periods (typically 40, 45 or 60 minutes). One class may use different smart boards or rooms over time. Asking teachers to sign into personal accounts on a shared board creates credential exposure and residual personal-data risk. A portable class account should show who is still scheduled to teach *that class today*; each teacher unlocks only their own scheduled lesson with a daily PIN.

### Agreed user experience

1. The **coordinator** creates classes for institutional needs and assigns eligible teachers.
2. A **teacher** has their own personal Kakshya account, managed independently of a class account. Multiple teachers can belong to the same class; the same teacher can teach multiple classes, including the same subject.
3. A **class account** can log into any compatible smart board/computer. It represents the logical class (for example, Grade 10A), **not a fixed room or a registered board**. When the room or board changes, simply sign into that class account again.
4. On class-account login, a **restricted lobby** shows the *entire day's remaining teaching entries* for **that class**: teacher, subject and period time. Do not show periods already completed. Repeated periods for the same teacher remain separate entries.
5. The coordinator issues a **daily teacher PIN**. **One PIN can be used by that teacher across different assigned classes on that day.** The PIN is not a teacher account password and does not open a full personal session.
6. The selected teacher enters their PIN; the server verifies institutional eligibility, that class's assignment, the appropriate scheduled period, daily PIN and period state. Unlock *only* the restricted teaching interface for that period.
7. Teachers upload/organize materials from **personal devices through personal accounts**, not via the shared class login. The teaching interface can present and annotate the teacher's previously authorized materials; preserve them in the existing Class Memory.
8. The coordinator sets period duration (e.g., 40/45/60 minutes). Teaching ends on explicit teacher action or a **server-enforced deadline**. The teacher may request **5 or 10 extra minutes**, subject to timetable/coordination policy.
9. After successful completion, revoke teaching access and return to that class's lobby. Remove the **completed occurrence**, not the teacher globally; other remaining teachers and this teacher's other pending periods remain.
10. A board crash or room change may **resume the same unfinished occurrence** with fresh verification. It must not create a second occurrence or overwrite another teacher's history.

### Non-goals for v1

- No physical board ID, registration, hardware fingerprint, room binding, MAC/IP allowlist, or compulsory room management.
- No general-purpose institution ERP (payroll, grading, attendance, finance, full scheduling suite).
- No replacement of personal teacher login, existing teacher assets, lesson renderer, teaching desk, or Class Memory.
- No class account as a full Django `authenticate.User`, platform administrator, teacher, or student.
- No guarantee that displayed material cannot be photographed or copied; the feature limits *application access*, not observation of visible pixels.
- No assumption of reliable offline teaching or perfectly recoverable strokes that never reached the server.

---

## 2. Definitions and trust boundaries

| Term | Definition / authority |
|---|---|
| Institution | Existing `operations.Institution`. Scoped ownership and policy boundary. |
| Class | Existing `classrooms.Classroom` where `organization_id` references the institution. Portable logical teaching class, not room. |
| Teacher identity | Existing `authenticate.User` with valid teaching entitlement, active institution role and active class teacher assignment. |
| Class account | **New, non-human restricted identity and credential**, associated with precisely one institution-owned class. No generic user/teacher API rights. |
| Class lobby session | **New scoped server session** after validating class-account credentials; permits only today's limited schedule and class sign-out/recovery entry. |
| Daily teacher PIN | **New institution + teacher + local-date credential**; same PIN for this teacher's authorized periods within this institution that school day. A different institution has separate issuance. |
| Scheduled period occurrence | **New immutable-enough dated schedule entry**: class + teacher + subject + intended time + duration + state. This, **not just the class or PIN**, is the once-only unit. |
| Teaching grant | **New, short-lived and revocable server-side capability** scoped to a specific occurrence, teacher, class lobby session and existing `TeachingSession`. |
| TeachingSession / ClassMemory | **Existing** lesson, annotations and immutable history; teacher attribution must remain the real human teacher, never a class account. |

A **class password** says, "This is the Grade 10A lobby." A **teacher PIN** says, "This is the named teacher today." The **server-side timetable, class assignment, active organization status and occurrence state** decide whether that teacher can teach *here and now*. Neither secret alone is sufficient.

### Authority hierarchy

1. Class-account credential permits only a restricted **class lobby**.
2. Teacher daily PIN presented in that lobby is verified by Django **alongside** eligibility and the exact occurrence.
3. Django issues an **occurrence-specific teaching grant**, not a personal account session.
4. Every teaching read/write/file endpoint validates the grant's operation, user attribution, class/occurrence, active status, current controller, deadline and revocations.
5. All personal account administration, private library browsing/upload, user profile, billing, institutional management and unrelated classes stay inaccessible via class-mode credentials.

---

## 3. Actors and role permissions

| Action | Institution owner/coordinator (personal login) | Teacher (personal login) | Class lobby only | Teacher's class-mode grant |
|---|---|---|---|---|
| Create/manage institution class | Yes, institution-scoped | No, unless separately authorized | No | No |
| Invite/assign/revoke teachers | Yes | No | No | No |
| Manage daily timetable & period duration | Yes | No by default | No | No |
| Issue/revoke teacher daily PIN | Yes | No by default | No | No |
| Log into a class lobby | With class credential (separate identity) | With class credential | Already signed in | N/A |
| See today's remaining teacher/subject/time entries | Institution policy view | Personal schedule as authorized | **Yes, for own class only** | No broad directory |
| Upload/rename/delete personal library materials | Only personal rights | **Yes, own resources** | **No** | **No** |
| Unlock a scheduled lesson | No bypass by institutional role alone | With eligible class-mode credentials & PIN | PIN required | Already unlocked |
| Present selected materials and annotate | Not through lobby | Personal-account teaching remains separate | **No** | **Yes, scoped to occurrence and teacher's eligible content** |
| Extend or end an active period | Coordinator override when authorized | Requested from teaching screen | No | Yes, within policy |
| Inspect completed institutional Class Memory | Existing read-only oversight rules | Existing teacher rights | **No** | Only minimal active/recovery content; no general history |
| Change teacher password or personal profile | No (except existing authorized management workflows) | Personal account only | **No** | **No** |

Existing institution-owner/coordinator authority and teacher material ownership described in `INSTITUTION_BOUNDARIES.md` remain intact. Coordinator *oversight of committed institutional lessons* is an existing separate read-only projection; it must not be expanded to live teacher-private library browsing via this feature.

---

## 4. End-to-end workflows

### A. One-time institutional setup

1. Institution owner/coordinator creates **Grade 10A**, **Grade 10B**, etc., in the existing institution workspace.
2. Assigns active institution-member teachers to each class. A teacher may teach multiple classes; a class may have multiple teachers; class assignment alone does **not** confer teaching time.
3. Generates a **separate class-account login credential** for each logical class; sets/rotates it using an authorized coordinator workflow. This is not the existing student join code (`Classroom.class_code`).
4. Configures each class's weekly timetable rules and/or dated overrides with **teacher, subject, local start time and duration**. Materialize dated occurrences for each teaching day.
5. Coordinator distributes class login securely to authorized school operators and today's teacher PINs privately. PIN generation should be automatic after coordinator approval, rather than manually typing a PIN per period.

### B. Daily preparation

1. At a deterministic **institution-local day boundary**, create today's occurrences from timetable rules + substitute/holiday/room-free overrides. Retain history.
2. Generate **one cryptographically random PIN per active eligible teacher per institution per teaching date**, with scoped rotation and issuance auditing.
3. Coordinator can issue/reissue/rotate/revoke a PIN or modify future occurrences. A changed assignment invalidates any pending authorization for the old teacher.
4. Teachers upload and attach their own material from **personal devices**, with existing uploader-ownership and class-resource permissions. Only eligible preselected/attached teacher-owned resources may appear in class-mode presentation.
5. If distribution fails, coordinator has a safe **regenerate/reissue** path; do not rely on a permanently displayed PIN board/dashboard.

### C. Portable class login

1. On **any** board/computer, choose **Institution class login** and enter the **class account identifier + password** over HTTPS.
2. Server returns a narrow **HttpOnly, Secure, CSRF-protected class-lobby session** bound to one class. No general Django user session is created.
3. The lobby shows **all today's remaining scheduled teaching entries for that class**, ordered by scheduled time: teacher display name, subject, time, and status (current / upcoming / available / interrupted). Do not leak email, phone, PIN, materials, Class Memory, student roster or other classes.
4. Upcoming periods remain **visible but locked** until their allowed start window. Completed/cancelled entries disappear from the *remaining* list; coordinator history retains them.
5. Refreshing the page keeps the narrow lobby (within its session lifetime). Moving rooms requires only a new class login on the replacement device, **no pairing or board identity**.

### D. Teacher unlock/start

1. Teacher selects the matching **period row**, not merely their name.
2. Teacher enters their institution-specific **daily PIN**. The board does not persist or log the PIN, nor use it as a Django account password.
3. Django atomically checks: live lobby session bound to class; institution active; class active; teacher active/entitled; institution role and class teacher assignment valid; exact occurrence assigned and within allowed window; daily PIN valid and not revoked; period not already completed; no incompatible active controller/session; attempts under limits.
4. Django **atomically claims the period**, mints a narrowly scoped board grant and **starts or resumes the one underlying TeachingSession** for this occurrence. Duplicate requests with the same idempotency key return the same result; races may not create two sessions.
5. Show the existing **in-person teaching desk** with that teacher's authorized lesson materials, whiteboards and annotation tools; omit full account UI, personal library, uploads, roster management and unrelated resources.
6. The PIN **remains valid for different, separately eligible occurrences in other classes** until it expires or is revoked. It does **not** authorize a second start of this completed occurrence.

### E. During the lesson

- Countdown uses the server-issued effective deadline, not the device clock. Display warnings at 10 and 5 minutes without obstructing teaching.
- Continuously persist teaching state/ink through existing guarded revision APIs, autosave queue and Class Memory pipeline.
- Teacher may upload or alter resources on **their personal account/device**; a controlled server refresh can make newly eligible resources available to the current lesson without granting upload privileges to the board.
- **Request 5 or 10 extra minutes** in the teaching interface. Django grants extension only when institution policy, timetable conflict checks and remaining allowances permit; otherwise show the reason and an option to contact coordinator. The coordinator may approve an exceptional override with audit.
- An eligible teacher may **End class** early, with an explicit finalization state. It should be difficult to hit accidentally and must not silently discard pending writes.

### F. End, auto-end and lobby return

1. End is triggered by an explicit authorized teacher action **or** the server-authoritative deadline.
2. Disable new teaching mutations at the deadline, perform idempotent finalization and persist the existing immutable Class Memory. Revoking the board token must not delete history.
3. On successful finalization mark the **occurrence completed**, invalidate its teaching grants, and navigate to the same **class lobby**.
4. The completed period disappears from **today's remaining list**. All other uncompleted periods remain, including a later period for the **same teacher** in the same class or another class.
5. If finalization fails or pending client edits were not acknowledged, enter **restricted finalizing/recovery** rather than pretending the class was safely saved. Protect any local recovery bytes from the next teacher.

### G. Room change, failure and substitute

- **Board fails mid-lesson:** sign into the *same class account* on another board, choose the interrupted period and re-enter the daily teacher PIN. Explicitly **transfer control** to the new session; revoke the old controlling grant. Resume the same TeachingSession with current server revisions; never duplicate it.
- **Two devices hold valid class logins:** both may show the lobby, but **at most one active teaching controller per class/period**. Class credentials alone cannot hijack the live teaching controller.
- **Teacher accidentally ends:** a completed period is closed. Coordinator may explicitly reopen for recovery using a new audited authorization linked to the *original* occurrence/session, not by undoing the history or opening a hidden second lesson.
- **Coordinator changes teacher/substitution:** update the future/affected occurrence, invalidate old eligibility and issue an authorized substitute PIN if needed; preserve existing teacher's already committed history.
- **Teacher's PIN compromised:** rotate/revoke the institution-day PIN and invalidate affected teaching grants; logging and incident response must be available.
- **Class/account disabled:** revoke lobby and teaching grants for that class and deny further resource access, while preserving historical Class Memory.
- **Institution internet outage:** no offline bypass of PIN, timetable or expiry. Existing unsynced ink may require per-identity protected recovery; never promise it was safely stored server-side when it was not.

---

## 5. Example: same daily PIN in two classes

| Date | Class | Teacher | Subject | Time | Daily PIN | Period state |
|---|---|---|---|---|---|---|
| Example school day | Grade 10A | Ms. Sharma | Computer Science | 09:00–09:45 | Same daily teacher PIN | Completed |
| Example school day | Grade 10B | Ms. Sharma | Computer Science | 11:00–11:45 | Same daily teacher PIN | Scheduled |
| Example school day | Grade 10A | Mr. Thapa | Mathematics | 09:45–10:30 | His separate daily PIN | Scheduled |
| Example school day | Grade 10A | Ms. Sharma | Lab / extra period | 13:00–13:45 | Same daily teacher PIN | Scheduled if explicitly assigned |

After Ms. Sharma's first period completes, her **09:00** Grade 10A row disappears from Grade 10A's remaining list. Her Grade 10B row remains on Grade 10B's list, and her explicitly scheduled **13:00** Grade 10A row remains on Grade 10A. No global "teacher used PIN today" flag.

**Once-only meaning:** unique **(scheduled occurrence, completion/start claim)**, not unique **(teacher, class, day)** or **(PIN, day)**. If an institution wants a default limit of one occurrence per teacher/class/day, enforce it as an optional **timetable creation rule**, with coordinator exceptions—not as an authentication shortcut.

---

## 6. Time and period policy

| Topic | Proposed v1 behavior |
|---|---|
| Standard duration | Coordinator-configured, typically 40/45/60 minutes; support other validated minute values if needed. |
| Time basis | Server UTC timestamps for persistence, institution IANA timezone for local timetable, school day and PIN validity; never rely on client clock or country guessing. |
| Start window | Proposed default: 5 minutes early until 15 minutes after scheduled start, configurable by institution. No teaching outside the window without coordinator exception. |
| Countdown | Begins on successful **server-authorized start**; base deadline is start timestamp + configured duration, **capped by any next scheduled period/room resource conflicts and institutional hard limits**. Late starts do not silently steal the next period. |
| Extend | Teacher requests +5 or +10 minutes; server checks clash and maximum allowance (proposed +10 total without coordinator intervention). |
| Manual end | Finalizes and closes access early; completed cannot be restarted normally. |
| Auto-end | Django deadline enforcement + dedicated periodic finalizer, with opportunistic on-request reconciliation. Stopping the browser timer or closing the tab must not extend access. |
| No network | Show status honestly and avoid creating a local-only authorized session. Revocation and expiry are server decisions. |
| Date boundary | Daily PIN and occurrence dates use institution-local calendar date, including across UTC midnight and DST where applicable. Define cross-midnight school periods before release. |

**Open decision:** whether the initial class timer uses `actual_start + configured_duration` with a hard scheduled-end cap, or always uses the timetable's fixed end. This proposal uses the former, **capped** by the next scheduled slot; validate with coordinators before implementation. Distinguish *time remaining* from *time safely available in the room*.

---

## 7. Architecture: reuse one backend and one lesson pipeline

```mermaid
flowchart TD
  Coord[Coordinator personal Django session] --> Admin[Institution scheduling & PIN administration API]
  Teacher[Teacher personal Django session] --> Library[Own library and resource uploads]
  Admin --> DB[(Institution class / assignments / timetable / PIN hashes)]
  ClassLogin[Class login on any board] --> Lobby[Restricted class-lobby session]
  Lobby --> Periods[Today's remaining periods for THIS class]
  Periods --> Unlock[Selected occurrence + daily teacher PIN]
  Unlock --> Gate[Atomic Django authorization]
  DB --> Gate
  Gate --> Grant[Scoped teaching grant]
  Grant --> Desk[Existing in-person teaching desk]
  Library --> Resources[Existing owner-checked class resources]
  Resources --> Desk
  Desk --> Session[Existing TeachingSession, annotation writes]
  Session --> Memory[Existing ClassMemory finalization]
  Memory --> Lobby
```

**Server implementation boundaries (proposed):**

- `operations`: coordinator/owner policy, timetable assignment, PIN issuance/audit, institution-level oversight.
- `classrooms`: class account credential and narrow lobby; class-to-institution scoping and assignment checks.
- `teaching`: occurrence grant validation, active-teacher attribution, session start/resume/transfer, time limits and existing persistence/finalization services.
- React: a new **class-login + class-lobby** route and **class-mode variant** of the existing teaching desk; do not fork a competing document renderer, annotation engine or Class Memory flow.

**Compatibility warning:** today's `backend/teaching/views.py` and `backend/teaching/services.py` authorize an ordinary logged-in `request.user` teacher and `TeachingSession.started_by` is a human user. A class lobby **must not** impersonate that user or simply bypass `IsAuthenticated`. Define a separate, explicit scoped-auth adapter/service which validates a grant, resolves the real assigned teacher, and calls the same domain operations with verified actor/context. Existing personal-account endpoints must keep their teacher checks. *Never change a shared class account into a teacher or pass a class login through generic personal-account endpoints.*

---

## 8. Proposed database design (migration required; none applied)

The names below are **proposed**, not current ORM models. Retain existing `User`, `Institution`, `InstitutionMembership`, `Classroom`, `ClassMembership`, `ResourceAsset`, `Resource`, `TeachingSession` and `ClassMemory`.

| New table / entity | Core fields and invariants |
|---|---|
| `ClassroomAccessCredential` | `classroom_id` unique, identifier unique, password_hash, enabled, rotated_at, rotated_by; no `User` / teacher/staff role. Institution derived from classroom. |
| `ClassroomLobbySession` | Random opaque token **hash** / Django server-side session key, `classroom_id`, created/expires/revoked, last_seen, auth_generation; limited scope; cookie HttpOnly/Secure/SameSite + CSRF. |
| `TeachingTimetableRule` | `institution_id, classroom_id, teacher_user_id, subject, weekday, local_start, duration_minutes, timezone, effective_from/to, enabled`. Validate membership, overlap, schedule policy. |
| `TeachingPeriodOccurrence` | `id, institution_id, classroom_id, teacher_user_id, subject, local_date, scheduled_start_at, scheduled_end_at, duration_minutes, status, actual_started_at, deadline_at, actual_ended_at, teaching_session_id nullable, source_rule_id, revision`. Unique occurrence ID and explicit period state; **one underlying lesson/session per occurrence**. |
| `TeacherDailyPin` | Unique `(institution_id, teacher_user_id, local_date)`; salted adaptive verifier / keyed verification value, issued_at, rotated_at, revoked_at, generation, failed-attempt metadata. **Never plaintext persistent PIN**. |
| `ClassroomTeachingGrant` | Token hash, `occurrence_id, classroom_id, teacher_user_id, lobby_session_id, teaching_session_id, grant_generation, controller_generation, issued_at, expires_at, revoked_at`. Short TTL, rotate/renew only while eligible. |
| `TeachingPeriodAuditEvent` | Timestamp, institution/class/period/actor IDs, event type, reason, previous/new state and optional correlation ID. **Never log PIN/password, raw grant or full lesson payload.** |

Suggested occurrence states: `scheduled → active → finalizing → completed`, plus `interrupted`, `cancelled`, `failed_finalization` and explicit `reopened_for_recovery` event/flag. Distinguish device/controller transfer from a second start.

**Required transaction/database invariants:**

- One `TeachingSession` bound to each occurrence (unique nullable `occurrence_id` on existing TeachingSession or equivalent unique relation).
- At most one active controller grant per occurrence and one active TeachingSession per class. Preserve the **existing conditional unique constraint** on active session per class.
- A completed occurrence cannot return to `scheduled` via an ordinary PIN attempt; exceptional recovery is audited, idempotent and references the same historical lesson.
- Concurrent unlocks, early end, timed auto-end, extension and transfer must serialize on the occurrence/session and use compare-and-swap/revision fencing, not client boolean flags.
- Scheduled period creation must reject unintended conflicting assignments. Support explicit, audited overrides for permitted exceptions.
- Credential rotation invalidates existing lobby/grant generations when policy requires; do not rely on deleting only a browser cookie.
- Changes to institution membership, teacher assignment, teaching entitlement and class operational state must invalidate future starts **and revoke ongoing class-mode permission immediately**, with safe lesson finalization/recovery.

---

## 9. API proposal — illustrative, **not existing endpoints**

All paths below need URL design review and are *not currently callable*.

| Route (illustrative) | Caller / operation | Security requirement |
|---|---|---|
| `POST /api/classroom-access/login/` | Anonymous → class lobby | Class identifier + credential, rate-limit, audit, HttpOnly cookie |
| `GET /api/classroom-access/lobby/` | Class lobby | Only its class's minimal remaining entries, no private names/emails beyond institution-approved display |
| `POST /api/classroom-access/logout/` | Class lobby | Revoke *lobby* token and associated grants; explicit online sign-out |
| `POST /api/classroom-access/periods/{id}/unlock/` | Class lobby | Daily PIN + exact occurrence, teacher membership/entitlement, time window, atomic claim, attempt limits |
| `POST /api/classroom-access/periods/{id}/resume/` | Class lobby | Fresh PIN, current revisions, explicit controller transfer / old grant revoked |
| `GET /api/classroom-access/periods/{id}/state/` | Scoped teaching grant | Active controller, deadline, server revisions; only authorized teacher/material projection |
| `POST /api/classroom-access/periods/{id}/extend/` | Scoped teaching grant | +5/+10, clash/limit checks, auditable; no client-set deadline |
| `POST /api/classroom-access/periods/{id}/end/` | Scoped teaching grant | Idempotent memory finalization and close |
| `GET/POST /api/institutions/{id}/classroom-access/...` | Institution owner/coordinator personal session | Manage class credentials, periods, PIN issuance/revocation, overrides, audit |

**Teaching resources and annotation writes must have a deliberately scoped class-mode API surface** (or an explicit isolated authorization adapter) rather than making existing teacher APIs believe `request.user` is a normal logged-in teacher. Cover PDF/PPTX/image source bytes, previews, rendered PDFs, embedded media, whiteboards, ink, moments, revisions, memory finalization and signed download URLs. No "file URL is unguessable" assumptions.

**Response semantics to design:** 401 for missing/expired session; 403 for invalid scope; 404 when revealing existence crosses class boundaries; 409 for already active/completed/conflicting period; 423 or 429 for lockout/rate-limits as appropriate. Avoid leaking whether a teacher's PIN exists or matches another class. Consistent generic PIN failure UI.

---

## 10. Security & privacy threat model

| Threat / abuse case | Required mitigation / test |
|---|---|
| Student sees a reused daily PIN | PIN alone has no power: require valid class lobby, specific assigned teacher/period and time window; prevent guessing with strict per-PIN/teacher/class/IP/institution limits and security monitoring. **Risk remains if the attacker also has class credentials and is present for an eligible period.** Consider phone confirmation/second factor in later phases. |
| Stolen class login credential | It grants **only minimal lobby**; strong credential, Argon2/PBKDF hashing via Django, throttles, revoke/rotate, coordinator ability to end all sessions. Display only necessary names, subject and time. |
| Six-digit PIN brute force | Use CSPRNG for issuance, recommend **8-digit numeric default** with an institution UX review; short TTL/day; adaptive/hash/keyed storage; shared persistent rate limits (not only per-process LocMemCache), lockouts and audit. Count attempts across devices/identifiers; avoid unbounded denial-of-service lockout abuse. |
| Teacher enters PIN on another class's board | Reject unless teacher is actually assigned to that logical class **and** period is eligible. Same PIN works in a second *authorized* class. |
| Reuse same class/period after completion | Transactionally deny; allow only an explicitly authorized audited recovery path. A new scheduled occurrence is a different unit. |
| Attack via forged `localStorage` teacher ID, role, time or deadline | Browser is untrusted. Identity, period completion, server time, PIN verification, resource visibility and auth are resolved on Django; cookies HttpOnly, no board grants or PINs in localStorage. |
| Someone opens teacher's private library/profile from board | Class-mode grant has **no** user API rights, uploader ownership still enforced, resource scope restricted to explicitly eligible material; uploads, personal-library listing, account/admin pages and cross-class calls deny. |
| Two devices start the same class | Atomic row locks, unique DB constraints, idempotency, one current controller and revocation/version fencing. |
| Device swap hijacks a session | Class password only opens lobby; resumption/transfer requires teacher PIN and occurrence eligibility; old controller revoked server-side immediately. |
| Teacher leaves organization or assignment changes midlesson | Permission checked per request, revoke grant; finalize/recover history safely. |
| CSRF/XSS/token theft | Same-origin/allowed origin checks, CSRF, HttpOnly Secure cookies, CSP/output escaping, never store reusable secrets in JS-readable storage, short grant lifetimes. |
| Previous teacher's data persists on board | No private resource bytes in shared persistent caches; memory-only grant; clear sensitive state on completion/transfer/logout, minimize lobby state and prefetch, prevent browser back from showing old private stage, `Cache-Control: private, no-store` for authenticated outputs. |
| Expired lesson still writable | Every mutation checks server deadline; server finalizer runs independently of browser; revision fencing rejects stale writes. |
| Network crash or failed save | Do not claim "Saved" unless acknowledged. Recover same session from server; preserve and isolate any pending local recovery draft with teacher/class/period identity; next teacher cannot inspect it. |
| Overly broad coordinator power | Owners/coordinators configure periods/PINs, but cannot impersonate teacher's personal account, freely read personal library or silently rewrite immutable Class Memory. Audit every override. |
| Sensitive operational logs | Redact PINs, passwords, opaque cookie/grant values, token query params, private lesson data. Limit audit visibility and retention. |

**Security acceptance is server-side.** Hidden React controls, once-per-day flags in localStorage, classroom join codes and device/IP identification **are not security boundaries**.

---

## 11. Coordinator operations and usability

- **Institution > Classes:** Create/rename/suspend class; assign/revoke multiple teachers; retain separate subject/period assignments.
- **Institution > Timetable:** Weekly periods, date exceptions, teacher substitutes, no-class holidays, duration policies, optional conflict warnings. A timetable can be minimal in v1 (create today's periods directly) but must not rely solely on free-form `Classroom.schedule_days`/`schedule_time` strings.
- **Institution > Classroom accounts:** Generate class login identifier and secret, rotate/revoke, show currently signed-in class lobby sessions, close them remotely. Never show teacher passwords.
- **Institution > Daily PINs:** Generate one per teacher/institution/local date; distribute privately once; rotate/revoke with clear explanation of who is affected; no public daily PIN list.
- **Institution > Live status:** Current teaching, overdue/finalizing/interrupted, next teachers, exceptions, and completion history. Avoid claiming "completed" before Class Memory finalization.
- **Institution > Exceptions:** Change assignment, approve timed extension when timetable permits, recover accidental end, manually terminate a compromised session. Every change records operator/reason/time and preserves history.
- **Teacher personal app:** Manage library/uploads, see own institution timetable and prepared materials, reset personal account credentials. Board login should never require teacher to expose their personal password.
- **Class lobby:** Display today's **full remaining teacher-period list** for only this class, with current/upcoming state; no completed entries; select a period, masked PIN entry, explicit error state; automatically return here when an authorized lesson completes.

### What is intentionally *not* a class account

The existing `Classroom.class_code` supports student class discovery/join flows; it is **not** a reusable class-login credential and must not become one. The class login is also **not** a machine-wide administrator login, a full staff Django user or an invitation link to become a teacher.

---

## 12. Implementation sequence

### Phase 0 — approval and design gates

- Confirm PIN digits and secure distribution method; decide if school staff can see a PIN again after issue (recommend **no**, regenerate instead).
- Confirm institution-local timezone/school-day boundary, late-start and extension policy; determine whether coordinator approval is mandatory for overlaps.
- Approve class-account credential provisioning, lost-password recovery and inactivity expiry.
- Threat-model a student seeing both classroom login and daily PIN, and decide whether optional phone confirmation is required for pilot institutions.

### Phase 1 — backend identity, timetable and audited credentials

- Models/migrations for class credential + lobby, schedule rules/occurrences, daily PIN verifier, scoped grants and audit events.
- Coordinator-scoped API; login PIN/login throttling backed by **shared Redis or edge service in production**.
- Daily occurrence materialization and random PIN issuance/rotation with testable timezone behavior.
- No changes to existing personal sign-in permissions.

### Phase 2 — scoped backend teaching permissions

- Transactional unlock/start/resume/transfer; grant revocation and lifetime; account/period/teacher/subject checks.
- Integrate the **existing** TeachingSession/ClassMemory services with explicit verified actor and bounded grant.
- Separate permission-checked board resource read/preview/pdf/media/annotation endpoints. No broad uploader-library endpoints.
- Effective deadline and extension service; periodic finalizer with on-request fallback, idempotency and safe failed-finalization status.

### Phase 3 — React institution and classroom UX

- Coordinator timetable, enrollment, PIN management and class login credentials.
- Class-account sign-in and full-day **remaining-teachers** lobby.
- PIN unlock, server countdown, +5/+10 requests, end/auto-end, safe return to lobby.
- Board-mode restrictions on existing teaching desk, no redundant lesson editor, no user profile/library upload navigation.
- Recovery and new-board transfer; optional personal-device material update while class remains live.

### Phase 4 — safety validation, pilot and rollout

- Migration rehearsal with isolated staging DB and backups; no destructive production reset.
- Full unit, API, browser and multi-tab/multi-device test suite plus accessibility.
- Controlled pilot: consecutive teachers, different classes/boards, late starts, room changes, outages, PIN leak/rotation and extensions.
- Confirm audit, retention, session expiry, no-cache behavior and coordinator support playbooks.
- Feature flag by institution; reversible rollout with prior personal-account teaching unchanged.

**Release gate:** do not merge/deploy until Django authorization tests, frontend checks, real smart-board/browser QA, revocation, concurrency, crash recovery and Class Memory parity are verified. The separate Phase 1 authentication work in draft PR #309 is not a substitute for these new class-mode security controls.

---

## 13. Acceptance scenarios / test matrix

| Scenario | Expected result |
|---|---|
| Teacher A has one daily PIN, assigned to Class X at 09:00 and Class Y at 11:00 | PIN unlocks **both** eligible periods, with distinct teaching sessions and Class Memories |
| Teacher A teaches Class X, ends, and re-enters same PIN on Class X | Completed period rejects a new start; completed row no longer in remaining queue |
| Teacher A has another distinct later occurrence in Class X | Later row stays and is eligible at its own scheduled time |
| Teacher A uses daily PIN in unassigned Class Z | Denied without exposing materials |
| Teacher B enters Teacher A's PIN in Class X | Cannot select/unlock Teacher B's occurrence using Teacher A's credential |
| Class X login on a replacement board, no hardware registration | Works after class credentials, even if physical room changed |
| Two devices try to unlock Class X period concurrently | Exactly one TeachingSession and one controlling grant; no duplicate Class Memory |
| Controller transferred from broken board to new board | New controller resumes same session; old controller loses write/file access |
| Class login credentials used without teacher PIN | Lobby only; no lesson file, uploads, roster, history or admin operations |
| Teacher PIN used outside its institution-local date | Denied; no role elevation |
| Wrong PIN guessed repeatedly | Shared rate-limit/lockout applies; generic errors; security audit |
| 45-minute class requests +5 with empty next slot | Granted if policy permits; effective deadline updated by server |
| +10 would overlap next scheduled lesson | Denied or explicit audited coordinator override; never silently grant |
| Browser timer paused, manipulated or closed | Server enforces end; no writing after effective deadline |
| App goes offline with unacknowledged strokes | Does not report saved/completed falsely; protected recovery state, no next-teacher exposure |
| Teacher's institution membership revoked midlesson | Board grant invalidated; no further private material reads/writes |
| Class account or PIN revoked | Relevant sessions stop functioning on next protected request; active control fenced |
| Coordinator observes class progress | Sees correct assigned teacher/period without broad personal-library access |
| Personal teacher signs in at home | Existing personal teaching flow unaffected; no class credential needed |
| Today's last period completes | Class lobby shows truthful empty/finished state, not archived personal content |

Automation should include negative tests that directly call every protected API with **(a)** class lobby cookie only, **(b)** another class's grant, **(c)** stale/expired grant, **(d)** another teacher's grant and **(e)** an altered browser-side ID.

---

## 14. Open design decisions (record before building)

| ID | Decision to settle | Proposed default |
|---|---|---|
| D-01 | Daily PIN length and distribution | Random **8-digit numeric**, institution-scoped, shown once via private coordinator issuance; not printed on board |
| D-02 | Room/hardware registration | **None**. Portable class login on any browser; no IP or device fingerprint dependence |
| D-03 | One-use unit | **Scheduled occurrence**, with same daily PIN reusable across separate eligible class occurrences |
| D-04 | Who controls timetable | Active institution **owner/coordinator**; class teacher role alone cannot manage it |
| D-05 | Timing policy | Actual start + configured duration, capped by timetable/next period; 5-minute early and 15-minute late-start windows proposed |
| D-06 | Extension policy | +5/+10 on request, max +10 total without coordinator override, no collision |
| D-07 | Class lobby TTL | Bounded server-side credential session, e.g. teaching-day lifetime with coordinator remote logout; exact idle policy TBD |
| D-08 | Two logged-in boards | Multiple restricted lobbies permitted; one active teaching **controller**, explicit authorized transfer |
| D-09 | Accidental completion | Coordinator-audited recovery reopening of original session/occurrence; no silent ordinary restart |
| D-10 | Identity confirmation after PIN observation | Daily PIN + restricted class login in v1; consider teacher-device approval as higher-security institution option |
| D-11 | When to materialize recurring periods | Institutional-day preparation with idempotent job + on-demand fallback; include holiday/override policy |
| D-12 | Internet failure and unsynced ink | Fail closed on new access; preserve only separately scoped recovery drafts; never claim unsynced ink is in Class Memory |
| D-13 | Class login provisioning | Coordinator-generated strong independent credential, rotated/revoked, distinct from `class_code`; exact UX TBD |
| D-14 | Preventing overlapping simultaneous teaching by one teacher | Default deny overlapping active teacher-controlled periods within institution, audited coordinator exception only |
| D-15 | Minimal teacher identity shown on lobby | Display name, subject and time only; institution approval for any extra fields, no student roster or personal contact data |

These are product and engineering review items, not permission for development to silently change the agreed one-PIN-across-classes or portable-class-login requirements.

---

## 15. Relationship to the existing codebase (as inspected 2026-11-07)

**Already present:**

- `backend/operations/models.py`: `Institution`, `InstitutionMembership` with owner/coordinator/teacher roles; scoped invitations.
- `backend/classrooms/models.py`: institution-owned `Classroom` and per-user `ClassMembership`; `Classroom.class_code` is currently **class discovery/join**, not class login.
- `backend/classrooms/institution_views.py`: existing institution class creation, person assignment and read-only institutional Class Memory oversight.
- `backend/classrooms/access.py`: requires a real active teacher/student membership and institutional role for normal Django access.
- `backend/teaching/models.py`: `TeachingSession.started_by` is a human user; `started_at`/`ended_at`, status, revisions, and a **unique active teaching session per class**.
- `backend/teaching/views.py` and `backend/teaching/services.py`: in-person start/end and existing Class Memory finalization; current endpoints require personal Django teacher authentication.
- `docs/architecture/INSTITUTION_BOUNDARIES.md`: teacher file ownership, explicit institution/class membership, read-only oversight and the rule that institutional features share the existing teaching product.

**Not present in these components:** portable class login principal, restricted lobby, teacher daily PIN verifier, structured dated timetable occurrence, once-only teaching period claim, class-mode capability token/authorization adapter, period-based expiry/extension job and lobby UI.

**Migration caution:** the current database contains meaningful institutional classes, teacher assets and saved Class Memories. Schema changes must be additive, backfilled carefully (if needed), tested against staging and never run against production without a reviewed rollback and backup plan. No request in this spec authorizes a merge, production deploy, destructive reset, or production migration.

---

## 16. Decision summary

**Agreed product constraints:** institution coordinators create classes and assign multiple teachers; each class has its **own portable class login** on any board; the class lobby shows **all of today's remaining teachers/periods**; teacher accounts and uploads remain personal; each teacher receives **one daily PIN reusable across different authorized classes**; each distinct scheduled period can be taught once, extended within policy, and ends manually or automatically; the board returns to its remaining-teachers lobby and removes only completed period entries.

**Security architecture recommendation:** do *not* turn a class account into a normal Django user and do *not* trust classroom PINs, localStorage, room IP or frontend completion flags as independent authorization. Class identity → narrow lobby → teacher/occurrence verification → short-lived server-granted teaching scope → existing TeachingSession/ClassMemory. Protect recovery, material ownership and audit from the outset.

**Next action:** review `D-01` through `D-15` with at least one coordinator and one teacher, then implement the backend authority boundaries and test fixtures before designing the final board UI.
