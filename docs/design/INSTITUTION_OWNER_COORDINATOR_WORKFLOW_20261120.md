# Institution owner and academic coordinator workflow

Date: 20 November 2026. Draft PR #323. No production deployment.

## Real organizational problem

The school/college principal may be the legal/institution account owner, but often a chairperson or administrator owns the institution while a principal, vice-principal, academic head or coordinator runs classes. Job titles are not reliable permission definitions. **Do not give all principals billing authority or require a legal owner to do classroom scheduling.**

Kakshya already implements `InstitutionMembership.Role.OWNER`, `COORDINATOR`, `TEACHER`, `STUDENT`, and legacy `MANAGER`. It also has existing invitation acceptance, classroom schedules, class assignments, Class Memory read-only oversight, and separate platform-staff subscription management. Build on those boundaries instead of adding a duplicate "principal" permission model.

## Who does what

| Action | Institution owner | Academic coordinator | Teacher | Platform staff |
|---|---|---|---|---|
| Request onboarding | Via approved app | Cannot approve own request | Can request if eligible | Review application |
| Appoint / remove coordinator | Yes; owner only | **No** | No | Legacy staff recovery only |
| Invite teachers/students | Yes | Yes | No institution-wide roster admin | Staff maintenance tools |
| Create classes, assign teaching personnel, organize rooms/schedule | Yes | Yes | Assigned classes only | Only with separate authorized capabilities |
| Inspect actual taught lessons via restricted institutional reader | Yes | Yes | Their own existing teacher routes | Depends on separate platform privileges |
| Teach / view teacher-only source files | Only if separately entitled and assigned | Only if separately entitled and assigned | If entitled and assigned | Staff status alone does not authorize |
| View latest subscription record/seat term | **Yes, read-only** | **No commercial details** | No | Yes |
| Issue, edit or suspend subscription | No | No | No | **Yes** |
| Replace institution owner | No automatic transfer | No | No | Explicit verified recovery procedure |

The backend remains authoritative. Hiding a button in React does NOT enforce any of these rules.

## Implemented owner journey

1. Operator approves institutional application, assigning applicant as owner. Existing institutions retain their prior membership.
2. Owner opens `/institutions`. Default tab **Overview** begins with a focused **Academic leadership** section instead of three KPI cards.
3. Owner sees accepted coordinators and pending coordinator invitations with expiration dates, plus a **read-only** recorded plan summary (no notes, staff identities or payment claims).
4. Owner selects **Invite academic coordinator**. This opens one-purpose invitation with the role fixed in the UI, an existing Kakshya account email and no temporary password creation. The Django managed-account endpoint also rejects direct coordinator creation, including by the owner: leadership access requires the recipient to accept in their own session.
5. The recipient signs into their **own** Kakshya account, sees the invitation in Institutions and accepts. An invitation grants no role until accepted. Pending invitations expire after 14 days.
6. Owner refreshes to see the accepted coordinator. The existing People section remains for other school roles and for owner-authorized removal.

**Invitation delivery is in-app, not SMTP/email.** The person must first have a Kakshya account. A future claim-by-email invitation would need one-time secure tokens, verified email ownership, idempotent acceptance, expiry and audit logging, not an unverified client-side role field.

## Implemented coordinator journey

1. Existing user accepts the invitation.
2. On entering `/institutions` with no explicit `tab` query parameter, coordinator lands at the existing **Classroom operations** / Today workspace.
3. Existing classroom tools already support timetable, rooms/boards, class management, teaching access preparation and teacher assignment. Coordinator may also choose Classes or People.
4. Coordinator's institution Overview (if opened) contains short academic shortcuts, not subscription billing forms.

Explicit deep links (`?tab=overview`, `?tab=people`, `?tab=classes`, `?tab=classroom`) remain valid, as do other institutions' owner workflows. Legacy `manager` defaults remain unchanged.

## Backend additions and safety

- `GET /api/institutions/<id>/` returns `pending_coordinator_invitations` (only for active owner) and `owner_plan_record` (only for owner, selected safe fields). Neither includes subscription internal notes, payment data or staff audit records. Coordinator gets an empty invitation list and null commercial record.
- New invitation recipient matching rejects ambiguous case-insensitive email accounts; unknown/inactive recipients are rejected.
- Accepting an invitation rechecks the issuer's **current active account and institution authority**. Coordinator invitations require the issuing owner still to be an active owner; teacher/student invitations require the issuer still to be active institution staff. A revoked coordinator or deactivated owner cannot leave outstanding invitations that grant access later.
- Coordinator invitations additionally require that the recipient has verified ownership of their **current Kakshya account email** both when issued and when accepted. A changed email invalidates old proof until reverified; this reuses existing `EmailVerificationState` and needs no migration. Teacher/student managed-account onboarding remains unchanged.
- Accepting an outdated invitation cannot replace a recipient's existing **active institution membership** (for example, silently changing a newer coordinator into a teacher). It returns a conflict and requires an administrator to resolve the role intentionally.
- Owner-only coordinator invitation and removal guards remain intact. The legacy managed-account creation endpoint no longer grants coordinator roles directly; it still supports teachers/students. The private institution overview and separate Django platform-staff subscription endpoints remain unchanged.
- No migration, tenant role enum alteration, billing mutation, payment processing, or production account change is introduced by the delegation layer.

## Acceptance

1. On local Django test DB, run `python backend/manage.py test classrooms.test_institution_leadership --noinput`. Check owner invitation is pending, only recipient can accept; accepted coordinator gets class operations; cannot appoint coordinators, remove the owner, or change subscription; a revoked owner cannot issue future privileges via stale invitation.
2. On frontend, run `node --test tests/institution-leadership.test.mjs` and `npm run check`.
3. Browser: owner sees current coordinator and pending invitation; clear role description. Owner invite UI has no create-account or change-role choices, and explicitly requires existing account. Newly accepted coordinator opens Today's classroom work.
4. Verify mobile and keyboard access, deep links, cross-tenant isolation, and existing teacher Class Memory privacy.
5. Do **not** merge PR #323 or deploy until local runtime + browser acceptance and an approved migration plan for the broader onboarding change.

## Screenshot-led school home simplification (20 November 2026)

Observed local owner screen at `/institutions?tab=overview`: redundant generic tab navigation, owner/role language, a large instructional leadership card, subscription terms and an empty lesson-history card all appeared above practical school tasks. The workspace sidebar displayed a different school under "Your institutions" because it was actually a **teacher-linked school**. That ambiguity matters more than styling.

This revision is an owner-facing **task home**, not another dashboard:
- School name as a single page title; remove the "Institutions" eyebrow and explanatory paragraph.
- On owner overview, show **Who manages your classes?** with accepted coordinator or pending invitation and a direct **Invite coordinator** action. One tap opens an owner-only, fixed-role invite form.
- Below it, three equally obvious task links: **People**, **Classes**, **Classrooms**. Owners can manage classes themselves; a coordinator is **optional**, not a required onboarding step.
- Keep subscription status under **Subscription details**, collapsed by default. Kakshya operator authority and billing honesty are unchanged.
- Hide the lessons card entirely when no saved Class Memory exists. Show the full read-only list when there are actual saved lessons.
- Hide the duplicated Overview/People/Classes/Classrooms navigation **on the owner/coordinator overview only**; retain it on detail screens and for legacy manager accounts.
- Rename teacher-linked sidebar schools from "Your institutions" to **Teaching at** on desktop and mobile. This stops implying that a school where the user teaches is the same as the school they own.
- Preserve existing class, roster, audit, invite-acceptance and role-check functionality. No database or role schema migration.

### Visual acceptance

At 100% zoom and at 375 px and 1366 px viewport widths, the first view for an owner with one school, zero coordinators and zero lessons should show the school name, one clear coordinator action, and three school-management destinations without scrolling through an empty lesson panel or an overview tab bar. At 80% zoom the typography must remain readable; the user screenshot was taken at 80%, but the solution must not rely on telling users to reset browser zoom. With a pending invitation, display a single understandable status; with a coordinator, show their name; with lessons, show only actual institution-scoped saved history. A school where the same user teaches but does not own appears under **Teaching at**, not as a second owner school.

Test navigation and reduced content, keyboard use and dialog focus, role separation, and loading/error states in a real browser before merging. Source-level checks alone cannot establish finished UX.

## Not implemented / policy decisions still needed

- **Department/grade-level coordinator scopes.** Current coordinator is institution-wide. If a college wants department heads with different class rights, this requires a separate explicit scoped-role model and server-side checks; do not imply it exists.
- **Transfer of ownership**, acting principal, temporary delegation, two-owner policy, approval of leadership changes, staff credential recovery, or school-specific billing authority. These require operator verification and audited transitions.
- **Subscription expiry enforcement**, actual payment collection and billing. Recorded dates do not yet globally gate classroom access.
- **Direct email invitation to a non-user.** Today's flow is intentional accept-in-account; no SMTP invitation has been added.

This is the first deliberately narrow delegation release, not a finished educational institution ERP.
