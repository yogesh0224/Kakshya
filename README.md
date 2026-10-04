# Kakshya Frontend

Kakshya is a teacher-first classroom workspace for college lecturers, tuition teachers and their students.

The frontend is being implemented one product page at a time so each route can be validated against the PRD, technical architecture, design system and approved UI direction before the next page is added.

## Current implementation

The current `main` branch contains the post-MVP-PRD product build, including:

- public Kakshya landing page at `/`, authentication entry, teacher account flows, teacher-issued student credentials and role-protected routes
- authenticated teacher Home at `/app`, Classes, Create Class and class workspace flows
- reusable Library and class resources
- teacher-managed student enrollment, credential reset/pause/restore, plus teacher-approved class-code requests
- class-scoped announcements
- live preflight, resource-first teaching stage, annotation, resource switching, session memory and end-class flow
- student Home, Classes, Resources and Live Stage
- additional broader-PRD work already integrated: assignments, offline downloads, notifications/search and settings/localization

See [the implementation audit](./docs/mvp/MVP_IMPLEMENTATION_AUDIT_2026-10-04.md) for the exact lean-MVP status and production gaps.

## Stack

- React 18
- JavaScript / JSX
- Vite
- Tailwind CSS
- Lucide React

## Run locally

```bash
npm install
npm run dev
```

## Production build

```bash
npm run build
npm run preview
```

## Frontend source of truth

The broader frontend specifications remain in [docs/frontend](./docs/frontend/README.md):

- Frontend Product Requirements Document v1.0
- Frontend Technical Architecture Specification v1.0
- Frontend Design System / Component Specification v1.0

The lean MVP PRD is maintained separately as the product-scope reference for the current validation build.

## Implementation note

The architecture document originally establishes TypeScript as the repository baseline. The current implementation uses JavaScript/JSX because the product owner explicitly selected React + Tailwind CSS + JavaScript for this build. The deviation is recorded in [ADR-001](./docs/decisions/ADR-001-javascript-frontend.md).


## Branch workflow

`main` is the only long-lived implementation branch.

For new work:

1. branch from current `main`
2. build one coherent vertical slice
3. open a PR into `main`
4. validate the flow
5. merge it
6. delete the feature branch immediately after merge

Merged branches are not kept as product history; GitHub PRs and the `main` commit history already preserve that history.


## Authentication prototype

The frontend authentication contract is implemented, but account/session persistence is still local-only until the backend is connected.

Student identity is teacher-provisioned. Adding a new student creates a Kakshya username and temporary password and enrolls that student in the selected class; email is not required. Existing student accounts can be reused across additional classes without generating another identity.

`/join` and `/join/:code` remain public entry points for class-code discovery, but a student must sign in with teacher-issued credentials before requesting access. The teacher approves or declines that request.

Teacher/student demo credentials remain available in the local prototype for frontend validation. Passwords and sessions are still browser-local and must be replaced by the production backend.


## Public / application routing

The product now separates the public website from authenticated workspaces:

```text
/                      public Kakshya landing page
/app                   teacher Home
/student               student Home
/auth/...               authentication
/join and /join/:code  class-code entry
```

Teacher sign-in and registration default to `/app`. Student sign-in continues to `/student`.
