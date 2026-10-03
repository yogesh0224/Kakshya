# Kakshya Frontend

Kakshya is a teacher-first classroom workspace for college lecturers, tuition teachers and their students.

The frontend is being implemented one product page at a time so each route can be validated against the PRD, technical architecture, design system and approved UI direction before the next page is added.

## Current implementation

### Teacher Home

The first production page focuses on the next teaching decision instead of generic dashboard metrics:

- compact date/context intro
- dominant next-class module with one green Start class action
- continue-from-last-class teaching context
- prepared resource previews
- today’s schedule
- actionable Needs attention items
- quick access to active classes
- English / Nepali-ready typography and layout
- desktop-first teacher responsiveness with a simplified narrow-screen shell
- WCAG-oriented focus states and reduced-motion behavior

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
