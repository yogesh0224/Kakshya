# Kakshya Frontend

Kakshya is a teacher-first classroom workspace for college lecturers, tuition teachers and their students.

The frontend is being implemented one product page at a time so each route can be validated against the PRD, technical architecture, design system and approved UI direction before the next page is added.

## Current implementation

The current `main` branch contains the post-MVP-PRD product build, including:

- public Kakshya landing page at `/`, neutral account authentication, teacher-issued learner credentials and role-protected routes
- unified authenticated workspace at `/app` for both learning and teaching contexts, plus Classes, Create Class and class workspace flows
- reusable Library and class resources
- teacher-managed student enrollment, credential reset/pause/restore, plus teacher-approved class-code requests
- class-scoped announcements
- live preflight, resource-first teaching stage, annotation, resource switching, session memory and end-class flow
- learner Classes, Materials, Resources, Live Stage and class notebook / Class Memory
- additional broader-PRD work already integrated: assignments, offline downloads, notifications/search and settings/localization

See [the implementation audit](./docs/mvp/MVP_IMPLEMENTATION_AUDIT_2026-10-04.md) for the October 4 lean-MVP baseline and production gaps. The neutral-account and class-scoped-role foundation landed afterward, so current routing and authorization behavior should be read from the application code and newer PR history.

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

Kakshya uses one neutral account identity. Teachers can still provision managed learner credentials for students who do not yet have an account; existing accounts can be reused across classes without generating another identity. Teaching capability is separate from account identity and is enabled through the teaching-access model.

`/join` and `/join/:code` remain public entry points for class-code discovery, but a student must sign in with teacher-issued credentials before requesting access. The teacher approves or declines that request.

Demo credentials remain available in the local prototype for frontend validation. Passwords, sessions, memberships, teaching entitlement and most classroom state are still browser-local and must be replaced or enforced by production backend services.


## Public / application routing

The product separates the public website from one authenticated workspace:

```text
/                      public Kakshya landing page
/app                   unified account Home
/classes               teaching and learning classes
/materials             learning materials
/student               compatibility redirect to /app
/auth/...               authentication
/join and /join/:code  class-code entry
```

All successful account sign-ins and registrations continue to `/app`. Teaching and learning permissions are resolved from teaching entitlement and class-scoped membership rather than from a permanent account role.
