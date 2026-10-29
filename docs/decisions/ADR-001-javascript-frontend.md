# ADR-001: Use JavaScript/JSX for the current Kakshya frontend build

- **Status:** Accepted
- **Date:** 2026-10-03
- **Decision owner:** Product / Frontend Engineering

## Context

The Kakshya Frontend Technical Architecture Specification v1.0 establishes React, TypeScript, Vite, Tailwind CSS and Lucide React as the original repository baseline.

For the current MVP implementation, the product owner explicitly selected **React + Tailwind CSS + JavaScript** and requested that pages be built and validated one at a time.

Keeping TypeScript artifacts while writing the product in JavaScript would create a misleading repository contract and unnecessary build complexity.

## Decision

The current frontend application is implemented in JavaScript/JSX.

- React remains the UI runtime.
- Vite remains the build/dev server.
- Tailwind CSS remains the styling system.
- Lucide React remains the icon system.
- TypeScript source/configuration is removed from the active application build.
- The product, design-system, accessibility, resilience and module-boundary requirements in the architecture specification continue to apply unless they are specifically dependent on TypeScript.

## Consequences

### Positive

- Matches the product owner’s requested stack.
- Reduces setup and type-tooling overhead while the product is being validated page by page.
- Keeps the active repository contract clear.

### Trade-off

- Compile-time type guarantees from the technical architecture are not available.
- Runtime API validation and disciplined component/data boundaries become more important when backend integration begins.

## Revisit condition

Revisit this decision if the team decides that TypeScript’s compile-time guarantees materially reduce integration or live-classroom risk. A migration should be explicit rather than mixing `.js/.jsx` and `.ts/.tsx` without a plan.
