# Kakshya — Teaching Workspace

A reviewable frontend slice of the teacher journey: **Today → class preflight → demo classroom → session summary**. It preserves the approved clean teaching workspace direction and introduces route, query, component and device-lifecycle boundaries.

This is a **demo frontend**, not a production-connected classroom. All classes, student counts, resources and session states are fixtures. No authentication, meeting provider, upload service or realtime backend is connected. Changes reset on refresh. Device checks run locally with explicit permission and stop on exit; entering the classroom stops device capture. Nothing is broadcast or saved to a server.

## Run and verify

Use Node 22 or newer.

```bash
npm ci
npm run dev
npm run build
npm test
npx playwright install chromium
npm run test:e2e
npm run format:check
```

Client-side routes require the production host to serve `index.html` for unknown application paths. `npm run preview` provides a local production preview.

## Included routes

| Route                                | Behavior                                                                            |
| ------------------------------------ | ----------------------------------------------------------------------------------- |
| `/teacher/today`                     | Next class, continuation, prepared material, schedule, attention and class switcher |
| `/teacher/classes`                   | Search classes; create a name-only sample class in memory                           |
| `/teacher/classes/:classId/overview` | Class identity, teaching desk and continuation                                      |
| `/teacher/library`                   | Search and visibility filter over sample resources                                  |
| `/teacher/library/:resourceId`       | Private sample preview and bounded page controls                                    |
| `/live/:classId/preflight`           | Optional camera/microphone checks, device selection, provider and online gates      |
| `/live/:classId/session/demo`        | Focus shell, explicit demo presentation, per-resource position and end summary      |

Only implemented destinations appear in navigation. Keyboard search opens with Ctrl/Cmd K. Mobile navigation uses a modal drawer; dialogs support Escape, focus containment and restoration through native `<dialog>` behavior.

## State review

Development builds include a collapsed review-state control. The `scenario` query parameter supports `ready`, `empty`, `unscheduled`, `live`, `provider`, `offline`, `error` and `loading`. It persists through internal navigation and is ignored in production. For example:

```text
/teacher/today?scenario=empty
/live/dbms/preflight?scenario=provider
```

The sample clock is fixed at **3 October 2026, 09:42 Asia/Kathmandu** so the next 10:00 class correctly shows “Starts in 18 minutes”; it does not represent the current clock. Real browser online/offline events also update gates. Offline sample content is bundled fixture data, not a service-worker cache of uploaded files.

## Architecture and design

- React 18 / TypeScript / Vite / Tailwind / Lucide are retained.
- React Router owns teacher and focus routes; preflight and classroom are lazy chunks.
- TanStack Query owns typed sample teaching-day loading, retry and cache. The fixture adapter is in `src/lib/api/demo.ts`; components do not call APIs directly.
- `src/components/ui` contains primitives, `components/domain` owns resource patterns, and features own page composition and behavior.
- Semantic CSS variables in `src/index.css` are bridged into Tailwind. Darker action/text shades preserve contrast instead of placing white text on the light success swatch. System/Inter fallbacks remain available; Devanagari fallback is declared, but Nepali translation and font delivery still need implementation and QA.
- Device checks handle denial, missing/busy devices, retry, selection and cancellation. A generation guard stops streams that resolve after unmount or cancellation.
- The demo stage restores each resource’s page when switching. It distinguishes private preview from explicitly presented demo content. Authored HTML sample lessons demonstrate the layout; they do not render real PDF pages. The document fixture repeats its teaching example across sample pages.

## Validation and limitations

Component tests cover start-class navigation, the single primary action, provider/offline gates, name-only class creation, permission recovery and late capture cleanup. Playwright covers the teaching journey, position continuity, keyboard search/focus, mobile navigation/overflow, permission denial, online recovery and automated accessibility checks. GitHub Actions runs build, component tests and browser tests on pull requests.

These checks do not constitute a full WCAG audit or production readiness. Before production, integrate authentication/role and membership enforcement, real teaching-day APIs and clock, provider/session contracts, resource conversion and visibility enforcement, persistence/offline recovery, Nepali copy, and live/student/assignment flows. Do not treat the demo’s provider status as a reachability or bandwidth test.

## Frontend source of truth

- [Product Requirements Document](docs/frontend/Kakshya_Frontend_PRD_v1.0.md)
- [Technical Architecture Specification](docs/frontend/Kakshya_Frontend_Technical_Architecture_Specification_v1.0.md)
- [Design System / Component Specification](docs/frontend/Kakshya_Frontend_Design_System_Component_Specification_v1.0.md)
