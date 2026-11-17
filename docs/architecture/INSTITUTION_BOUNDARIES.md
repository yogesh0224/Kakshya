# Kakshya institution boundaries

> **Planned extension (not implemented):** Portable institution class-account login,
> a restricted daily teacher schedule lobby, and institution-scoped reusable
> teacher daily PINs are specified in
> [Institution Classroom Access v1](./INSTITUTION_CLASSROOM_ACCESS_SPEC_V1.md)
> ([implementation tracker #310](https://github.com/yogesh0224/Kakshya/issues/310)).
> That design adds **new scoped class-lobby and teaching-grant principals**;
> it does **not** change this document's current personal-account
> ownership, teacher-file, institution membership, or Class Memory boundaries.

**Scope:** One React application, one Django backend, one database, one
teaching desk and one immutable Class Memory implementation. Institutions
are an optional management layer; they are not a second teaching product.

## Data and ownership

- `authenticate.User`: one Kakshya identity, regardless of how many schools
  or personal classes a person uses.
- `operations.Institution` and `operations.InstitutionMembership`: the
  existing platform institution records and institution-specific roles.
- `classrooms.Classroom.organization_id` (nullable): the ownership boundary.
  A null value is an independent teacher class. The `institution` text field
  is only descriptive and **never** authorizes access.
- `classrooms.ClassMembership`: explicit role in a specific class, always
  required for teaching or studying, including inside an institution.
- `authenticate.TeachingEntitlement`: the user may teach; the separate
  `personal_class_creation_allowed` flag authorizes independent class
  creation. Institution-provisioned teachers start with that flag disabled.
  Existing independent approvals retain it.
- `TeachingSession` and `ClassMemory`: the existing records. They are not
  duplicated or reauthored by the institution feature.

Institution Class Memory stays attached to the institution-owned classroom
when the teacher leaves. A principal cannot obtain access to the teacher's
personal classes or personal file library.

## Authority matrix

| Operation | Independent classroom | Institution classroom |
|---|---|---|
| Create class | User with independent teaching access | Active institution owner/coordinator |
| Assign people | Authorized class teacher | Institution owner/coordinator |
| Teach/annotate | Teacher membership + teaching access | Teacher class assignment + active organization membership + teaching access |
| Study | Active student membership | Student class assignment + active organization membership |
| Read committed Class Memory | Existing authorized class members | Existing authorized members; org administrators have a separate read-only oversight projection |
| Revoke access | Existing class controls | Org administrators revoke organization membership or class assignment |
| Manage institution accounts | N/A | Active owner/coordinator |
| Create another organization | Independently approved teacher or platform admin | Delegated institution-only entitlement does not grant this |

All authority is checked on Django endpoints, not inferred from React
navigation or local browser caches.

## Accounts

- School-created accounts receive a randomly generated one-time password;
  the user must change it before using regular product APIs. Students may
  use a username instead of an email.
- Existing accounts are **invited**, not duplicated or silently attached.
  An invitation expires after 14 days and may only be accepted or declined
  by the logged-in invitee. Existing independent teaching permission is
  preserved after accepting an institution invitation.
- An active coordinator who also has teaching entitlement can be explicitly
  assigned to teach a class; being a coordinator alone grants no teacher
  session access.
- Revoking institution membership blocks institutional class access even
  if an old ClassMembership record remains active. Personal class access
  is unaffected.

## UI boundaries

- Independent teachers retain the existing sidebar, classes page, teaching
  desk, resource library and Class Memory.
- Optional institution setup appears in an approved independent teacher's
  account menu. Institution staff or users with pending invitations receive
  the Institutions navigation item.
- Classes show a discreet Personal/Institution label. Both open the **same**
  existing class routes. Teachers cannot edit managed rosters; coordinators
  administer enrollment in the institution workspace.
- The institution overview reads completed Class Memory metadata and
  teaching order, plus genuinely active session records. No new lesson
  title, report or syllabus is required.
- Clicking a completed lesson opens the **existing student Class Memory
  reader**: actual slides/PDF/image pages, whiteboard surfaces and preserved
  teacher ink in the saved order. This is not a second teaching renderer.
- Principal/coordinator replay uses an **organization-scoped, read-only**
  projection of the *committed teaching moments*, not the narrower student
  download-library visibility rules. A class-presented PDF, presentation or
  whiteboard remains reviewable even if its file is marked present-only or
  teacher-private in the library. **Only resources explicitly referenced in
  that saved institution-owned lesson qualify**; unrelated private files,
  personal classroom records, and unattached teacher assets remain private.
  File, PDF-preview and PPTX media delivery are each scoped to the exact
  institution, saved lesson, and recorded material. No broad teacher-class
  membership is granted, and ordinary student permissions remain unchanged.
  Note: visual PDF playback uses source bytes of the *recorded* PDF; the
  institution's review right therefore includes that presented document,
  not an isolated raster of just its displayed pages.
- Institution inspection does not write student study progress or enable
  teacher actions. Standalone personal lessons are never returned to
  institution viewers.

## Migrations and verification

Always migrate the *same database* used by the running Django server.
Back up meaningful data first. Do not reset PostgreSQL or delete memories.

```sh
python backend/manage.py migrate
python backend/manage.py showmigrations authenticate operations classrooms
python backend/manage.py makemigrations --check --dry-run
python backend/manage.py test classrooms.test_institutions
python backend/manage.py test authenticate classrooms teaching operations
npm run check
```

Automated browser acceptance: `tests/browser_institutions.py`, discovered by
`tests/run_browser_suite.py`. Test the same user in both contexts and
cross-organization denial before approving the rollout.

## Out of scope

No second teacher app, no second Class Memory, no principal-side editing,
no topic/title-entry requirement, no teaching quality scores, no fees,
attendance, syllabus planning or broad ERP capabilities.
