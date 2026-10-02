# Kaksha — Teacher-first classroom frontend

A complete React + TypeScript + Tailwind CSS frontend implementing the Teacher-First Classroom design guidelines.

## Stack
- React + TypeScript
- Vite
- Tailwind CSS
- React Router
- Lucide icons

## Run locally
```bash
npm install
npm run dev
```

Build for production:
```bash
npm run build
npm run preview
```

## Main demo routes
- `/sign-in` — auth shell
- `/teacher` — teacher day agenda
- `/teacher/classes/dbms` — persistent class workspace
- `/teacher/library` — teaching-resource library
- `/live/preflight/dbms` — pre-live check
- `/live/dbms` — live Teaching Desk
- `/live/dbms/annotate` — annotation state
- `/live/dbms/whiteboard` — working pointer-drawing whiteboard
- `/student` — student home
- `/student/live/dbms` — student live stage
- `/ops/accounts` — support-only console

## Design implementation
The frontend encodes the two-environment system from the design specification:
- **Paper mode**: `#F7F4ED` canvas, warm-white surfaces, ink text, pine actions, border-led hierarchy.
- **Live mode**: `#101613` chrome, bright document stage, stage-first layout, no global app navigation.

It also follows:
- teacher desktop / student mobile-first role differences
- 3-destination teacher global navigation
- persistent class-local navigation
- reusable resource workflow
- present-only / class-visible / downloadable permissions
- live-stage continuity and degraded-network state
- explicit loading/processing/error-friendly component patterns
- reduced-motion CSS handling
- accessible focus states and 44px mobile hit-target intent

## Scope
This is a frontend prototype with realistic local mock data. It intentionally does **not** include backend authentication, database persistence, real video/WebRTC, file conversion, push notifications, or payment/ERP functionality. Those integration seams are represented in the UI and routes so they can be connected to APIs later.

## Review every screen
Open `/dev/routes` while the dev server is running. It links all major pages/states so product/design/QA can inspect them individually without navigating the full workflow.
