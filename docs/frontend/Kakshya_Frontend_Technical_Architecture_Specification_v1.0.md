# Kakshya Frontend Technical Architecture Specification v1.0

> Repository-native text edition of the approved frontend specification. The source document was authored as a DOCX; this Markdown edition is committed for version control, review, and implementation reference.

<PARSED TEXT FOR PAGE: 1 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 1
KAKSHYA
Frontend Technical Architecture 
Specification
Teacher-first classroom SaaS · React web application · v1.0
Specification intent This document converts the frontend PRD into a concrete engineering 
architecture. A developer should be able to use it to decide where code belongs, how data moves, how 
live teaching state is represented, how failures recover, how APIs are consumed, and what must be 
tested before a route can be called production-ready.
Document field Value
Document owner Frontend Architecture / Product Engineering
Primary audience Frontend engineers, tech leads, QA automation, 
platform/API engineers, security, SRE/observability and 
product engineering
Status Implementation architecture baseline; intended to govern 
the production frontend
Product source Kakshya Frontend PRD v1.0 and Teacher-First Classroom 
design specification
Current repository baseline React 18 + TypeScript + Vite + Tailwind CSS + Lucide React
Architecture stance Feature-oriented, typed, API-driven, resilient to network 
failure, provider-agnostic for live teaching
Scope boundary Frontend runtime, repository structure, data/state 
architecture, integration contracts, testing, observability 
and delivery. Backend internals remain outside this 
document.
<PARSED TEXT FOR PAGE: 2 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 2
Document contents
1. Architecture mandate and source-of-truth hierarchy
2. Architecture principles and non-negotiables
3. Runtime stack and library decisions
4. Repository organization and module boundaries
5. Application boot, providers and rendering model
6. Routing, layouts and authorization
7. State architecture
8. API client, contracts and error model
9. Authentication, session and permissions
10. Domain model and TypeScript contracts
11. Live classroom architecture
12. Resource and document architecture
13. Upload, processing and file lifecycle
14. Offline and low-bandwidth architecture
15. Realtime events, presence and synchronization
16. Forms and validation
17. Localization and locale architecture
18. Accessibility architecture
19. Security and privacy controls
20. Performance architecture and budgets
21. Observability, analytics and diagnostics
22. Error boundaries, failure recovery and resilience
23. Testing architecture
24. Build, environment and configuration management
25. CI/CD and release engineering
26. Feature flags, migrations and backward compatibility
27. API integration contracts and examples
28. Engineering governance and architecture decision records
Appendix A. Recommended repository tree
Appendix B. Route-to-module ownership
Appendix C. Live-session state machine
Appendix D. Performance and quality budgets
Appendix E. Definition of done for frontend architecture
<PARSED TEXT FOR PAGE: 3 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 3
1. Architecture mandate and source-of-truth hierarchy
Kakshya is not a generic dashboard application. The frontend has to support ordinary SaaS management 
pages, resource-heavy document workflows, a persistent class workspace, mobile-first student flows, and a
realtime live-teaching environment without making each area feel like a separate product. The 
architecture therefore needs strong boundaries between domain behavior, reusable interface primitives, 
server-state orchestration and realtime session state.
This specification deliberately distinguishes product truth from implementation choice. The Frontend PRD
owns product scope, user journeys, required states and route behavior. The Design System / Component 
Specification owns visual tokens, component anatomy and interaction behavior. This Technical 
Architecture Specification owns code organization, runtime dependencies, data movement, integration 
seams, resilience and delivery. If an engineering shortcut would violate the PRD or design-system 
behavior, the shortcut is invalid even if it produces a visually similar screen.
Precedence rule PRD defines what the product must do; this document defines how the frontend 
should be structured to do it; the design-system specification defines how the interface must look and 
behave. Implementation code should never become an undocumented fourth source of truth.
Authority Owns Does not own
Frontend PRD Scope, user jobs, route requirements, 
product states, acceptance outcomes.
Detailed component styling or code 
architecture.
Technical Architecture Runtime, modules, state, integrations, 
contracts, tests, performance, security 
and delivery.
Product scope changes or visual￾system overrides.
Design System / Components Tokens, components, responsive rules, 
states, motion, accessibility behavior.
Business rules or API semantics.
Backend/API specifications Persistence, service behavior, data 
ownership, auth infrastructure and 
processing.
Frontend information hierarchy or 
component rendering.
2. Architecture principles and non-negotiables
The architecture should be boring in the places where ordinary SaaS patterns are enough and deliberately
specialized only where teaching requires it. Authentication, forms, search and server-state fetching should
use conventional, well-understood patterns. Live presentation, resource reuse, offline reading, annotation 
state and provider abstraction deserve custom domain logic because they are part of the product’s 
differentiator.
<PARSED TEXT FOR PAGE: 4 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 4
Principle Engineering consequence
Feature ownership over page dumping Code is organized around product capabilities such as 
classes, resources, live sessions and assignments. Pages 
compose these capabilities; pages do not own all logic.
Server state is not global application state Fetched entities, cache invalidation and mutations belong in
a server-state layer. Zustand/Context must not become a 
replacement for a query cache.
URLs carry navigation state Class IDs, resource IDs, tabs, filters that should survive 
refresh, and shareable selections belong in the URL. 
Ephemeral hover/open-menu state does not.
Realtime has an explicit state machine The live room must not be a collection of unrelated 
booleans. Joining, connected, degraded, reconnecting, 
ending and ended are modeled explicitly.
Provider abstraction Meeting/video infrastructure is hidden behind an adapter 
so Google/Zoom/managed RTC choices do not leak through 
page components.
Typed boundaries API payloads are validated at the boundary and 
transformed into domain types before the rest of the UI 
consumes them.
Recoverability is a feature Retry, reconnect, stale-cache rendering and local draft 
preservation are part of architecture, not error-message 
polish.
Accessibility is architectural Focus restoration, route announcements, keyboard 
semantics and reduced motion are implemented in shared 
infrastructure rather than fixed page by page.
Performance is budgeted Bundles, image/document preview loading, live-room 
startup and route transitions have explicit budgets and 
instrumentation.
Security follows least privilege Teacher-only, student-only and support-only routes are 
gated in both UI and API. Hiding a button is never treated as
authorization.
3. Runtime stack and library decisions
The current repository establishes React, TypeScript, Vite, Tailwind CSS and Lucide React as the frontend 
baseline. The production application requires additional infrastructure for routing, server-state 
management, form validation, localization, testing and observability. These additions should be 
introduced as architectural dependencies, not opportunistically per feature.
<PARSED TEXT FOR PAGE: 5 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 5
Concern Default choice Why this is the default Replacement rule
UI runtime React 18+ with TypeScript Matches current repository 
and ecosystem; supports 
concurrent rendering 
patterns and mature 
testing/tooling.
Change only through an ADR
because it affects every 
feature.
Build/dev server Vite Fast local development and 
simple production bundling 
for a client-rendered SaaS 
application.
A framework migration 
requires a product need 
such as SSR/edge rendering, 
not preference.
Styling Tailwind CSS + semantic 
design tokens
Current baseline; efficient 
for component 
implementation when raw 
utility values are 
constrained by tokens.
No one-off color/spacing 
values in feature code unless
approved.
Routing React Router Nested layouts and route￾level code splitting fit 
teacher/class/live/student 
shells.
Equivalent router requires 
the same nested/layout/data 
capabilities.
Server state TanStack Query Caching, mutation lifecycle, 
retries, background refresh 
and query invalidation are 
distinct from app state.
Do not replace with home￾grown fetch hooks.
Ephemeral client state Zustand for bounded stores; 
local state by default
Live-room/tool state 
sometimes spans distant 
components, while ordinary 
component state should stay 
local.
A store must have a named 
domain owner and reset 
policy.
Forms React Hook Form + Zod Efficient forms plus schema 
validation shared with API 
parsing where practical.
Any replacement must 
preserve accessible errors 
and typed schemas.
Localization i18next/react-i18next or 
equivalent
Supports English/Nepali 
resources, namespaces, 
interpolation and async 
language loading.
Do not hardcode 
translatable copy in 
component logic.
Icons Lucide React Already in baseline; 
consistent stroke style and 
accessible labeling.
Custom icon only when no 
semantic equivalent exists.
Unit/component tests Vitest + React Testing 
Library
Vite-aligned and user￾behavior-oriented testing.
Avoid implementation-detail
tests.
API mocking MSW One mock layer can support 
component tests, Storybook 
and local contract scenarios.
Mocks must mirror 
documented API contracts.
End-to-end Playwright Multi-browser, network 
controls and reliable 
route/workflow tests.
Critical live/offline flows 
require browser-level 
coverage.
<PARSED TEXT FOR PAGE: 6 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 6
Concern Default choice Why this is the default Replacement rule
Component documentation Storybook Makes component states and
visual regressions 
reviewable independently of
product pages.
Production components 
should not exist only inside 
route screens.
Dependency policy Libraries are chosen to remove infrastructure work, not to decorate the stack. A 
new runtime dependency needs a clear owner, bundle-cost review, maintenance signal, accessibility 
implications and an exit strategy.
4. Repository organization and module boundaries
The repository should evolve from the current single-page prototype into a feature-oriented application. 
The goal is not maximum abstraction. The goal is predictable ownership: a developer should know 
whether a piece of logic belongs to the application shell, a reusable UI primitive, a domain feature, an 
entity adapter or a route composition.
src/
 app/ # application boot, providers, router, global boundaries
 routes/ # route definitions and route-level composition
 features/
 auth/
 classes/
 resources/
 assignments/
 announcements/
 live-session/
 notifications/
 search/
 settings/
 entities/ # normalized domain types + entity-specific adapters
 components/
 ui/ # design-system primitives
 domain/ # reusable Kakshya domain components
 layouts/ # TeacherShell, ClassWorkspaceShell, LiveShell, StudentShell
 lib/
 api/ # HTTP client, contract parsing, error normalization
 realtime/ # socket transport and event registry
 storage/ # localStorage/IndexedDB/service-worker adapters
 analytics/ # typed event client
 i18n/
 accessibility/
 hooks/ # truly cross-domain hooks only
 styles/ # token bridge/global CSS
 test/ # shared test utilities, MSW handlers, factories
<PARSED TEXT FOR PAGE: 7 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 7
Feature modules may import from shared UI, shared libraries and entity contracts. Shared code should 
not import feature code. Features may communicate through explicit public APIs or shared entity/query 
layers rather than reaching into another feature’s private folders. This direction prevents the live 
classroom from accumulating hidden dependencies on unrelated teacher-management pages.
Layer May depend on Must not depend on
app / routes layouts, features, entities, shared 
libraries and UI
Feature-private implementation details
when a public feature API exists.
features entities, shared UI, shared libraries routes or another feature’s internal 
files.
entities API schemas, shared libraries route components, feature 
presentation code.
components/ui tokens, accessibility helpers domain business rules or API clients.
lib browser/runtime primitives feature components.
5. Application boot, providers and rendering model
Kakshya is primarily an authenticated client-rendered SaaS application. Initial boot should be small and 
deterministic: load runtime configuration, restore the user session, initialize language and theme 
preferences, start analytics/error reporting, mount query and router providers, then render the 
appropriate shell. Expensive domain code should load at route boundaries rather than during global boot.
Global providers should remain few. A provider that exists only for one feature is a signal that it belongs 
inside that feature. The global tree should typically include ErrorBoundary, RuntimeConfigProvider, 
AuthProvider, QueryClientProvider, I18nProvider, RouterProvider, AnalyticsProvider and Toast/Overlay 
roots. Live-session providers should mount only inside the live route.
Boot stage Behavior Failure behavior
Runtime configuration Read environment-safe public config 
such as API base URL, websocket URL, 
feature-flag endpoint and release ID.
Render a branded configuration error 
if the app cannot determine its 
backend environment.
Session restore Attempt token/session refresh and load
minimal user/role profile.
Unauthenticated users route to sign-in; 
temporary refresh errors show retry 
before destructive logout.
Locale restore Use persisted preference or browser 
locale; fall back to English.
Never block app boot because a 
translation namespace fails; fall back 
to default strings.
Query hydration Restore permitted cached data only if 
the offline strategy enables it.
Stale data must be visibly marked 
when freshness cannot be verified.
Route mount Load route chunk and required shell. Route-level error boundary provides 
retry and a safe navigation option.
<PARSED TEXT FOR PAGE: 8 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 8
6. Routing, layouts and authorization
Routes should mirror the information architecture rather than the current file tree. Teacher global routes 
live under a teacher shell; class routes use a nested class workspace shell; live sessions use a full-screen 
live shell; student routes use a separate student shell. This lets each shell own navigation, focus 
management and loading boundaries without conditionals scattered through page components.
/auth/sign-in
/auth/create-account
/join/:classCode
/teacher/today
/teacher/classes
/teacher/classes/:classId/overview
/teacher/classes/:classId/resources
/teacher/classes/:classId/students
/teacher/classes/:classId/assignments
/teacher/classes/:classId/sessions
/teacher/library
/teacher/notifications
/live/:classId/preflight
/live/:classId/session/:sessionId
/student/home
/student/classes/:classId
/student/classes/:classId/resources
/student/classes/:classId/assignments
/student/live/:sessionId
/settings/profile
/settings/preferences
/settings/language
/support/...
Authorization is enforced twice. The router prevents a user from entering a route that is not relevant to 
their role, but every API request still relies on backend authorization. Class membership and resource 
visibility are data permissions, not route permissions, so a teacher route guard cannot be used as proof 
that the teacher may access an arbitrary resource ID.
Route behavior Requirement
Code splitting Teacher collections, class workspace, live classroom, 
student experience and support console ship as separate 
top-level chunks.
Deep links Opening a valid class/resource/session URL after sign-in 
must return the user to that destination, not always to 
Home.
Unknown object 404/410/permission errors use distinct copy and never 
reveal the existence of restricted resources unnecessarily.
<PARSED TEXT FOR PAGE: 9 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 9
Route behavior Requirement
Local tab state Class workspace tab belongs in route path; temporary 
drawer/filter state may use query parameters where 
shareable.
Scroll restoration Preserve expected list positions on back navigation; reset 
intentionally when switching unrelated classes/routes.
Focus restoration On route changes, programmatically move focus to the page
heading/landmark when appropriate and announce the 
new context.
7. State architecture
A major source of frontend complexity is treating every kind of state the same. Kakshya separates server 
state, URL state, local component state, cross-component application state, persisted preference state and 
realtime session state. Each category has a distinct lifetime and synchronization model.
State category Owner Examples Persistence
Server state TanStack Query Classes, resources, 
assignments, roster, 
notifications, session 
records.
Query cache; optionally 
persisted for explicit offline 
features only.
URL state Router/search params Current class, local tab, 
resource ID, shareable 
filters, session ID.
Browser history.
Local UI state Component Open menu, hover, input 
reveal, local selection before
commit.
None.
Feature client state Bounded Zustand store Live stage selection, 
annotation toolbar mode, 
participant rail visibility.
Usually reset on feature exit;
selective session recovery 
may persist.
Form state React Hook Form Create class, assignment, 
settings, announcement 
drafts.
Draft persistence only where
loss would be costly.
Preference state Settings query + lightweight 
cache
Language, reduced media, 
default mic/camera, 
downloads.
Backend account preference 
plus local fast cache.
Realtime state Live-session store/state 
machine
Connection phase, 
participants, stage pointer, 
teacher-follow position, 
hands/questions.
Session-scoped; recoverable 
snapshot stored briefly for 
reconnect.
State duplication is forbidden when it creates multiple authorities. For example, the resource entity 
fetched from the API remains query state; a live session may store only the resource ID and stage position, 
<PARSED TEXT FOR PAGE: 10 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 10
not a second editable copy of the whole resource. Derived values should be selectors or memoized 
computations rather than synchronized state.
8. API client, contracts and error model
The HTTP client is a small infrastructure layer that owns base URL, credentials/tokens, correlation IDs, 
request cancellation, timeout policy, response parsing and error normalization. Feature code calls typed 
endpoint functions or generated clients; it does not call fetch directly. Raw JSON should be validated at the
boundary with Zod or an equivalent schema before it becomes a domain object.
type ApiErrorCode =
 | "AUTH_REQUIRED"
 | "FORBIDDEN"
 | "NOT_FOUND"
 | "CONFLICT"
 | "VALIDATION_FAILED"
 | "RATE_LIMITED"
 | "PROCESSING_FAILED"
 | "PROVIDER_UNAVAILABLE"
 | "NETWORK_UNAVAILABLE"
 | "UNKNOWN";
interface FrontendError {
 code: ApiErrorCode;
 message: string; // safe user-facing fallback
 requestId?: string; // support correlation
 retryable: boolean;
 fieldErrors?: Record<string, string>;
 cause?: unknown; // never rendered directly
}
Features map normalized errors into product-specific recovery. A 409 while creating a class might keep 
form data and explain the conflict. A provider-unavailable error during preflight should keep the teacher 
in the same class and offer retry/fallback. A generic toast is not an acceptable universal error strategy.
Mutation type Default behavior Notes
Low-risk metadata edit Optimistic only when rollback is 
unambiguous.
Example: mark notification read.
High-value content creation Pessimistic save with visible progress 
and draft preservation.
Example: assignment creation, 
announcement publishing.
File upload Multipart or direct-to-object-storage 
workflow with progress, cancellation 
and retry.
Do not hold large files in global state.
Live-session action Immediate local intent + realtime 
acknowledgement.
Mic/camera UI distinguishes requested 
vs confirmed provider state where 
relevant.
<PARSED TEXT FOR PAGE: 11 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 11
Mutation type Default behavior Notes
Permission change Pessimistic or carefully optimistic with 
explicit rollback.
Privacy-sensitive changes should never
silently fail.
9. Authentication, session and permissions
Authentication UX must support adults who use phone/email-based accounts and students who may join 
through class codes or simplified credentials. The frontend should not assume every learner has a 
personal email. Session storage and refresh behavior should follow the backend authentication model; 
tokens should not be placed into long-lived localStorage if secure cookie-based sessions are available.
Role checks are coarse-grained: teacher, student and support. Fine-grained permissions are object-level: 
class membership, resource visibility, session access, present-only material, downloadable material and 
support data access. UI helpers can express these permissions, but the backend remains authoritative.
Permission concept Frontend requirement
Teacher-private resource Never render in student queries, cached lists, notifications 
or URL previews.
Present-only resource Student may receive synchronized rendered stage content 
during live class but cannot open/download the source after
class.
Class-visible resource Student may open the resource from the class; download 
depends on resource policy.
Support access Support routes show a clear support-context banner and 
audit sensitive inspections/actions.
Expired session Attempt safe refresh; preserve unsent form/live recovery 
state before redirecting to sign-in if refresh is impossible.
10. Domain model and TypeScript contracts
Frontend types should reflect product concepts rather than backend table shapes. API DTOs may change 
independently; adapter functions convert them into stable domain entities. Entity IDs are opaque strings. 
Dates are transported in ISO-8601 and parsed deliberately; display formatting always goes through locale 
utilities.
type ID = string;
interface ClassSummary {
 id: ID;
 name: string;
 subject?: string;
 institution?: string;
<PARSED TEXT FOR PAGE: 12 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 12
 studentCount: number;
 nextSession?: SessionSummary;
 status: "active" | "archived";
}
interface ResourceSummary {
 id: ID;
 name: string;
 kind: "pdf" | "slides" | "image" | "video" | "link" | "practice";
 processing: "ready" | "processing" | "failed";
 visibility: "private" | "present-only" | "class-visible";
 downloadable: boolean;
 lastUsedAt?: string;
 thumbnail?: AssetRef;
}
interface SessionSummary {
 id: ID;
 classId: ID;
 mode: "online" | "physical";
 startsAt: string;
 status: "scheduled" | "live" | "completed" | "interrupted";
}
The final contract should include User, TeacherProfile, StudentProfile, Class, ClassMembership, Resource, 
ResourceBookmark, Assignment, Submission, Session, SessionResourceUsage, Announcement, Notification
and LiveParticipant. Entities should not carry view-specific booleans such as `showGreenBorder`; visual 
state is derived by components.
11. Live classroom architecture
The live classroom is the most specialized part of Kakshya and should be treated as its own bounded 
frontend subsystem. It combines provider/media state, Kakshya session metadata, realtime participant 
events, a synchronized presenter stage, resource rendering, annotation overlays, whiteboard state and 
failure recovery. This complexity must not leak into ordinary class pages.
11.1 Live-session state machine
A state machine or reducer with explicit phases governs room lifecycle. The exact library is less important 
than the explicit model. Avoid `isJoining`, `isConnected`, `isReconnecting`, `isEnding` booleans that can 
accidentally become true at the same time.
State Meaning Allowed transitions UI consequence
idle Class context loaded; no join 
attempt.
preflight, exited Show Start/Join entry point.
preflight Devices/provider/resource 
readiness being checked.
joining, idle, failed Keep class identity visible; 
resolve recoverable 
blockers.
<PARSED TEXT FOR PAGE: 13 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 13
State Meaning Allowed transitions UI consequence
joining Session exists and 
provider/realtime 
connections are being 
established.
connected, reconnecting, 
failed
Disable duplicate join; show 
precise progress.
connected Live teaching operational. degraded, reconnecting, 
ending
Enable stage controls and 
realtime actions.
degraded Core session works but 
media/network quality 
reduced.
connected, reconnecting, 
ending
Keep stage/resources 
primary; reduce video 
quality first.
reconnecting Transport/provider lost; 
recovery attempts active.
connected, degraded, failed, 
ending
Freeze/preserve stage 
snapshot and explain what 
is retained.
ending Teacher/student exit is being
committed.
ended, connected if 
cancellation allowed
Prevent duplicate end and 
preserve summary data.
ended Session closed. idle/new session Navigate to summary or 
class context.
failed Cannot continue current 
transition.
preflight, joining, exited Offer specific retry/fallback; 
never erase class context.
11.2 Provider adapter
Video/meeting infrastructure is represented by a `LiveProviderAdapter` interface. The application shell 
knows whether the teacher is connected, device permissions, attendee/media status and the provider 
session token, but it should not render provider-specific meeting URLs or IDs as the primary UX.
interface LiveProviderAdapter {
 preflight(options: DevicePreferences): Promise<PreflightResult>;
 connect(session: LiveSessionToken): Promise<void>;
 disconnect(): Promise<void>;
 setMicrophone(enabled: boolean): Promise<MediaState>;
 setCamera(enabled: boolean): Promise<MediaState>;
 setScreenShare(source: ScreenSource | null): Promise<ShareState>;
 subscribe(listener: (event: ProviderEvent) => void): () => void;
}
11.3 Presenter-stage synchronization
The presenter stage is Kakshya-owned even if video is provider-owned. The teacher publishes a stage 
descriptor through the realtime channel: resource ID, version ID, presentation mode, current page/slide, 
zoom/fit intent when relevant, and annotation/whiteboard revision. Students in Follow Teacher mode 
render the descriptor; students who temporarily browse independently keep a local cursor but retain a 
one-tap return to the current teacher stage.
<PARSED TEXT FOR PAGE: 14 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 14
Stage concept Architecture rule
Resource switch Publish new descriptor only after the target renderer 
reports ready enough to avoid a blank flash.
PDF/slide position Teacher page/slide is authoritative for followers; student 
independent browsing never mutates teacher state.
Annotation Store vector operations separately from immutable source 
material; identify resource/version/page.
Whiteboard Use room/session-scoped document state with periodic 
snapshots; switching away does not destroy the board.
Screen share Provider/RTC screen share is a different presentation mode 
but still represented in the same stage state machine.
12. Resource and document architecture
Resources are long-lived teacher assets, not attachments owned by one class. The frontend library queries 
teacher resources independently from class-resource relationships. Sharing a resource to a class 
creates/updates relationship metadata rather than duplicating the underlying file. This is essential to the 
upload-once/reuse-everywhere product promise.
Rendering is adapter-based by resource kind. PDF, slide-converted document, image, video, link and 
practice content expose a common preview interface while retaining kind-specific controls. The live stage 
should ask the renderer for capabilities rather than checking resource kinds throughout the UI.
interface ResourceRendererCapabilities {
 paginate: boolean;
 zoom: boolean;
 annotate: boolean;
 bookmark: boolean;
 downloadable: boolean;
}
interface ResourceRenderer {
 prepare(resource: ResourceVersion): Promise<void>;
 getCapabilities(): ResourceRendererCapabilities;
 goTo(position: ResourcePosition): void;
 getPosition(): ResourcePosition;
}
12.1 Versioning and stale content
Bookmarks, session history and annotations must refer to a resource version, not only a resource ID. 
When a teacher replaces a file, the UI should preserve the old version for historical session records or 
explicitly explain that a bookmark may no longer resolve. The frontend must not silently point an old 
lesson record at unrelated new pages.
<PARSED TEXT FOR PAGE: 15 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 15
13. Upload, processing and file lifecycle
Upload is a multi-stage workflow: local validation, transfer, server acknowledgement, asynchronous 
processing, preview readiness and final availability. The UI must represent those stages independently. A 
completed network upload is not the same as a ready-to-present resource.
Stage Frontend behavior Retry semantics
Selected Validate filename, size and supported 
type locally; show 
destination/visibility.
User can remove before transfer.
Uploading Show per-file progress and cancel; 
prevent accidental navigation only 
when truly necessary.
Retry transfer without creating 
duplicate logical resource when 
possible.
Uploaded / processing Allow teacher to continue other work; 
show background processing state.
Processing retry may be server-driven 
or user-triggered.
Ready Generate thumbnail/preview, allow 
sharing, bookmarking and 
presentation.
No retry required.
Failed Preserve resource record and safe 
metadata if useful; show reason 
category.
Retry processing or replace file 
depending on error.
Large file bytes should not live in React state or Zustand. Upload managers track references, progress and 
abort controllers. Direct-to-object-storage uploads are preferred when the backend supports signed upload
URLs because they reduce API-server load and make progress/cancellation easier.
14. Offline and low-bandwidth architecture
Offline support is selective, not a promise that every feature works without connectivity. The first priority 
is graceful degradation: cached student resources, visible previously loaded class context, local drafts, and 
live-session state preservation during short connection loss. Actions that require server authority must 
clearly indicate they are queued, unavailable or awaiting reconnection.
Capability Offline behavior Storage
Student downloaded resources Open approved cached copies and 
show version/date.
Cache Storage/IndexedDB metadata; 
encrypted storage only where platform
provides it.
Teacher library metadata May show stale cached list with an 
offline banner.
Persisted query cache with strict data 
scope.
Assignment draft Save locally and sync after 
reconnection when user expects draft 
preservation.
IndexedDB/local durable draft store.
<PARSED TEXT FOR PAGE: 16 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 16
Capability Offline behavior Storage
Live session Cannot be truly offline; preserve last 
stage snapshot and attempt reconnect.
Memory + short-lived local snapshot.
Notifications/search Show cached/recent only if 
implemented; label partial results.
Query cache.
A service worker/PWA layer should be introduced only when offline resource access is implemented, not 
merely to make the app installable. Cache policies must be version-aware and must never retain teacher￾private resources on shared student devices without explicit policy.
15. Realtime events, presence and synchronization
Realtime transport is responsible for ephemeral classroom events: participant presence, hand raises, 
questions, live stage descriptors, connection quality and session control. Durable entities such as 
assignments and resource metadata still flow through the API/query layer. This separation prevents 
reconnect replay from becoming a substitute for durable persistence.
Event family Examples Reliability expectation
Presence participant.joined, participant.left, 
media.changed
Best-effort with periodic authoritative 
snapshot.
Teaching stage stage.changed, position.changed, 
whiteboard.revision
Ordered per session; reconnect 
requests latest authoritative snapshot.
Q&A hand.raised, hand.lowered, 
question.created, question.resolved
Question creation should be 
acknowledged so student knows it was 
accepted.
Session control session.started, session.ending, 
session.ended
Authoritative and idempotent; clients 
reconcile against session API.
Network quality connection.degraded, 
connection.recovered
Local/provider derived; not necessarily
persisted.
16. Forms and validation
Forms use persistent labels, schema-based validation and server-error mapping. Client validation catches 
format and obvious completeness issues; it must not duplicate business rules that can change 
independently on the backend. Server field errors are mapped back to controls while non-field errors stay 
near the action area.
Draft behavior is explicit per form. A create-class dialog can safely rely on in-memory state because it is 
short. A long assignment or announcement draft should warn before destructive navigation or persist 
locally. File upload progress is not embedded inside form serialization; it is a related asynchronous 
workflow.
<PARSED TEXT FOR PAGE: 17 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 17
Form requirement Rule
Validation timing Do not show errors before the user interacts unless a submit
attempt occurred. Revalidate corrected fields promptly.
Submit state Disable duplicate submission while preserving keyboard 
focus and a clear progress label.
Server error Keep user input. Never clear a form after failed save.
Accessibility Associate labels, helper/error text and `aria-invalid`; focus 
the first invalid field after failed submit when useful.
Unsaved changes Prompt only for material loss, not every trivial toggle.
17. Localization and locale architecture
All user-facing copy is externalized by namespace. Core namespaces should align with product domains 
rather than pages so components can be reused. English is the initial source language, with Nepali 
supported through Noto Sans Devanagari or a tested fallback. Date, time, number and relative-time 
rendering must use locale utilities rather than string concatenation.
locales/
 en/
 common.json
 classes.json
 resources.json
 live.json
 assignments.json
 settings.json
 ne/
 common.json
 classes.json
 resources.json
 live.json
 assignments.json
 settings.json
Translation keys should describe meaning, not English wording. Layout must tolerate longer labels and 
Devanagari vertical metrics. Do not set control heights so tightly that Nepali glyphs clip. User-generated 
class/resource names are displayed as entered and are not translated.
<PARSED TEXT FOR PAGE: 18 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 18
18. Accessibility architecture
Accessibility must be encoded into shared components and route infrastructure. A page cannot 
compensate for a primitive button that does not expose focus or a modal that does not trap/restore focus. 
WCAG 2.2 AA is the baseline for all production routes.
Area Architecture requirement
Focus management Route changes, drawers, modals and live overlays define 
explicit focus entry and restoration behavior.
Keyboard All primary teacher workflows, including resource selection
and live controls, remain operable without a pointer.
Announcements Use polite live regions for upload completion, reconnect 
state, stage changes when relevant and form submission 
outcomes.
Color Semantic status always has text/icon/pattern support; color 
alone never carries meaning.
Motion Global reduced-motion preference suppresses 
translations/animated stage transitions while preserving 
state feedback.
Documents Presenter controls expose page/slide numbers and keyboard
navigation; annotation tools have text equivalents/tooltips.
Captions If live video/audio supports captions, caption state is treated
as a first-class provider capability and persisted preference 
where supported.
19. Security and privacy controls
Frontend security cannot replace backend enforcement, but it can prevent unnecessary exposure and 
reduce accidental leakage. Sensitive data should not be embedded into bundle-time environment 
variables, analytics payloads, console logs or URLs. Resource visibility is checked before generating 
previews, downloads or share links.
 Use secure backend-managed sessions/cookies when available. If bearer tokens are unavoidable, keep 
lifetimes short and isolate storage decisions behind the auth client.
 Apply Content Security Policy and safe embed rules through deployment configuration. External links 
opened from class resources use `rel="noopener noreferrer"` where appropriate.
 Sanitize or strictly render user-authored rich text. Prefer structured content over arbitrary HTML.
 Never send student names, raw assignment text, resource filenames or private URLs to analytics 
unless explicitly required and reviewed.
 Support-facing screens display only the minimum data needed for the incident and create audit events
for sensitive actions.
 Shared-device logout clears user-scoped caches and downloaded private metadata that is not explicitly
retained by offline policy.
<PARSED TEXT FOR PAGE: 19 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 19
20. Performance architecture and budgets
Performance is especially important because Kakshya targets ordinary laptops and student phones with 
variable connectivity. The architecture should prioritize fast useful content rather than a perfect all-at￾once render. The live stage and current class context load before secondary activity feeds or analytics.
Budget Target / guardrail Measurement
Initial JS for authenticated shell Keep shell + current route comfortably 
below 250 KB gzip where practical; 
large renderers must be lazy.
Bundle report in CI.
Route chunk Ordinary management routes should 
avoid importing PDF/video/live 
libraries unless used.
Chunk dependency inspection.
Teacher Home LCP <2.5s on representative mid-tier 
laptop / normal 4G test profile.
Synthetic + field RUM.
Student Home LCP <2.5s on representative mid-tier 
Android / 4G.
Synthetic + field RUM.
Live stage ready Preloaded prepared resource should 
become presentable quickly after 
session connect; track p50/p95.
Custom instrumentation.
Resource switch Avoid blank frame; stage swap target 
<300ms after renderer-ready for 
cached/prepared content.
Custom event timing.
Input responsiveness INP target <200ms for common non￾live interactions.
Web Vitals/RUM.
Layout stability CLS <0.1; fixed preview aspect ratios 
and skeletons reserve space.
Web Vitals.
PDF rendering, slide previews, video players, annotation engines and whiteboards are loaded only when 
the relevant resource or live tool is used. Lists with hundreds of students/resources may virtualize, but 
small class lists should not pay virtualization complexity by default.
21. Observability, analytics and diagnostics
Production issues in a live classroom are hard to debug from screenshots alone. The frontend needs 
release IDs, structured errors, request IDs, provider/session correlation and meaningful product events. 
Diagnostics should make it possible to answer whether failure happened during API creation, provider 
connection, realtime transport, resource rendering or client permissions.
Signal Minimum data Privacy rule
Frontend exception release, route, component boundary, 
sanitized stack, correlation IDs.
No resource content or student text.
<PARSED TEXT FOR PAGE: 20 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 20
Signal Minimum data Privacy rule
API failure endpoint name, status/error code, 
request ID, retry count, duration.
No raw token/query data containing 
PII.
Live connection session pseudonymous ID, lifecycle 
transition, provider adapter, network 
category, reconnect count.
Do not record media content.
Resource render resource kind, processing state, 
renderer, load duration, failure 
category.
Prefer kind/version metadata, not 
filenames.
Product analytics typed event name, role, route/domain, 
safe IDs/attributes.
Use pseudonymous identifiers; explicit 
event schema review.
Analytics events are defined in a typed registry so feature code cannot invent inconsistent names. The PRD
funnel events such as class_created, resource_added, session_started, live_joined and 
assignment_submitted should be implemented through this registry.
22. Error boundaries, failure recovery and resilience
Kakshya uses layered boundaries. A fatal error in a resource preview should not crash the whole teacher 
shell. A failure in the participant rail should not eject the teacher from the live stage. Error boundaries 
should match user recovery boundaries.
Boundary Catches Recovery
Application boundary Boot/configuration and catastrophic 
render errors.
Reload, support code, safe sign-out 
only if necessary.
Route boundary Unexpected page/feature exception. Retry route, return to safe parent 
route.
Panel boundary Non-critical panel such as recent 
activity or resource preview.
Inline retry/alternative while rest of 
page remains usable.
Live stage boundary Renderer/annotation failure. Keep session connected, offer reload 
resource or switch to 
whiteboard/screen share.
Realtime boundary Socket/provider disconnection. Transition state machine to 
degraded/reconnecting and preserve 
latest stage.
23. Testing architecture
The testing pyramid follows risk rather than arbitrary percentages. Pure utilities, schema adapters and 
state reducers receive unit tests. Components receive behavioral tests for accessibility and state variants. 
<PARSED TEXT FOR PAGE: 21 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 21
Critical cross-feature journeys receive Playwright coverage with mocked or test-environment APIs. Live 
session state transitions deserve deterministic tests independent of a real media provider.
Layer What to test Examples
Unit Pure transformations, schemas, state 
machines, selectors, utilities.
API DTO adapter, live reducer, 
permission selector, locale formatter.
Component User-visible behavior and accessible 
states.
Button loading/focus, resource row 
processing/error, file uploader, tabs, 
modal focus.
Feature integration Multiple components + query/mutation
+ mock API.
Create class, share resource, upload 
processing flow.
E2E Critical journeys, routing, permissions, 
network recovery.
Teacher activation, start live, student 
join, assignment submission, 
reconnect.
Visual regression Design-system stories and high-value 
route states.
Home, class workspace, live stage, 
student mobile, error/reconnect states.
Accessibility automation axe-style checks plus keyboard/manual
review.
Every core route and component story.
MSW scenarios should include success, empty, slow, validation error, permission denied, server error, 
rate limit, processing failure and offline/network interruption. Teams should not wait for a broken staging
backend to test these states.
24. Build, environment and configuration management
Build-time environment variables are public to the browser unless they are consumed only by the build 
system. Secrets therefore never belong in Vite client variables. Runtime configuration should expose only 
public endpoints, release metadata, supported providers and feature-flag bootstrap information.
Environment Purpose Data expectations
Local Developer iteration against MSW or 
dev backend.
Safe test data; feature flags easy to 
override.
Preview / PR Ephemeral visual/functional review. Mock or isolated test backend; no 
production credentials.
Staging Integrated QA and pre-release 
rehearsal.
Production-like auth/API/realtime with 
non-production data.
Production Customer traffic. Strict monitoring, CSP/security 
headers, immutable release ID.
The build should emit source maps to the error-monitoring service without exposing them as ordinary 
public assets if the deployment strategy supports private upload. Every deployment is tagged with a 
release ID that appears in diagnostics and support information.
<PARSED TEXT FOR PAGE: 22 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 22
25. CI/CD and release engineering
A frontend change is not ready because `npm run build` succeeds. CI enforces formatting/lint, type 
checking, unit/component tests, accessibility checks where automated, bundle-size budgets, production 
build, and selected Playwright smoke tests. Preview deployments enable product/design review before 
merge.
Pipeline stage Blocking checks
Pull request fast checks TypeScript, lint/format, unit tests, component tests for 
changed packages, build, bundle diff.
Preview review Route smoke, visual regression on changed critical 
stories/screens, manual product/design review when UI 
changes.
Merge/main Full test suite, production build, artifact signing/retention as
applicable.
Release Staging smoke, migrations/flag readiness, error 
budget/incident check, production deploy, post-deploy 
smoke.
Rollback Previous immutable build remains deployable; flags can 
disable risky frontend behavior independently of rollback 
where possible.
26. Feature flags, migrations and backward compatibility
Feature flags should isolate risky product capabilities such as a new live provider, annotation engine, 
offline cache strategy or redesigned class workspace. Flags are not permanent conditional clutter. Each 
flag has an owner, intended audience, default, telemetry, removal date and fallback behavior.
The frontend must tolerate rolling backend deployment when practical. API changes use additive 
contracts or versioned endpoints. A client should not assume that a just-released backend field is 
universally present unless the deployment contract guarantees it. Local persisted data such as offline 
manifests or draft schemas includes a version and migration/clear strategy.
27. API integration contracts and examples
This section defines frontend expectations rather than backend implementation. Endpoint names can 
change, but response semantics must support the UI states required by the PRD.
Capability Frontend expects
Class list/detail Summary optimized for Home/Classes plus detailed class 
payload; cursor pagination if large; stable next-session 
semantics.
<PARSED TEXT FOR PAGE: 23 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 23
Capability Frontend expects
Resource library Filter/search/sort; processing and permission status; 
thumbnail/preview references; version metadata.
Uploads Create upload intent, signed transfer or multipart target, 
finalize/processing status, retryable failure categories.
Sharing Idempotent resource-to-class relationship updates and 
visibility/download policy.
Live session Create/start/join/end session, provider token/adapter 
metadata, current session state, latest stage snapshot.
Realtime Authenticated connection scoped to session/class with 
resumable snapshot/reconnect semantics.
Assignments/submissions Draft/active/closed lifecycle, due time, upload references, 
idempotent submit where feasible.
Notifications Unread count, grouped feed, mark read, deep-link target 
metadata.
27.1 Pagination and filtering
Lists use cursor-based pagination when ordering can change frequently or data volume is large. Filter/sort
parameters that should survive refresh are encoded into URL search parameters. Search endpoints should
return enough display context to identify results without forcing one network request per row.
27.2 Idempotency and duplicate action protection
Start session, submit assignment, create announcement and other user actions susceptible to retry should 
support idempotency keys or equivalent backend semantics. The UI prevents double-click duplicates but 
cannot rely on button disabling as the only protection against network retries.
28. Engineering governance and architecture decision 
records
This architecture should evolve through explicit Architecture Decision Records (ADRs) for choices with 
broad or irreversible impact. An ADR records context, decision, alternatives and consequences. Minor 
component implementation choices do not need ADRs; changes to router, server-state library, auth storage
model, live provider, offline data architecture, analytics platform or design-token delivery do.
ADR topic Why it requires a record
Auth/session storage Security model and every API call depend on it.
Live provider/RTC infrastructure Impacts bundle, UX capabilities, reconnect behavior and 
cost.
<PARSED TEXT FOR PAGE: 24 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 24
ADR topic Why it requires a record
PDF/slide rendering engine Affects live teaching, annotation coordinates, performance 
and accessibility.
Offline storage strategy Changes privacy, cache invalidation and device storage 
behavior.
State-management library change Can create pervasive coupling and migration cost.
SSR/framework migration Changes routing, build, data-fetching and deployment 
architecture.
Appendix A. Recommended repository tree
src/
├─ app/
│ ├─ bootstrap.tsx
│ ├─ providers.tsx
│ ├─ router.tsx
│ └─ error-boundaries/
├─ layouts/
│ ├─ TeacherShell.tsx
│ ├─ CollectionShell.tsx
│ ├─ ClassWorkspaceShell.tsx
│ ├─ LiveShell.tsx
│ ├─ StudentShell.tsx
│ └─ SettingsShell.tsx
├─ routes/
│ ├─ teacher/
│ ├─ student/
│ ├─ live/
│ ├─ settings/
│ └─ support/
├─ features/
│ ├─ auth/
│ ├─ classes/
│ ├─ resources/
│ ├─ live-session/
│ ├─ assignments/
│ ├─ announcements/
│ ├─ notifications/
│ └─ search/
├─ entities/
│ ├─ class/
│ ├─ resource/
│ ├─ session/
│ ├─ user/
│ └─ assignment/
├─ components/
│ ├─ ui/
│ └─ domain/
<PARSED TEXT FOR PAGE: 25 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 25
├─ lib/
│ ├─ api/
│ ├─ realtime/
│ ├─ storage/
│ ├─ i18n/
│ ├─ analytics/
│ └─ accessibility/
└─ test/
 msw/ ├─
 factories/ ├─
 render.tsx └─
Appendix B. Route-to-module ownership
Route family Owning feature(s) Primary shell
/teacher/today classes + resources + notifications Teacher shell
/teacher/classes classes Collection shell
/teacher/classes/:id/* classes + contextual feature Class workspace
/teacher/library resources Collection shell
/live/* live-session + resources Live shell
/student/home classes + assignments + resources Student shell
/student/classes/:id/* classes/resources/assignments Student shell
/student/live/:id live-session Live shell / student variant
/settings/* settings/auth Settings shell
/support/* support/operations Support shell
Appendix C. Live-session state machine
From Event To Frontend responsibility
idle OPEN_PREFLIGHT preflight Load class/resource 
readiness and device state.
preflight START joining Create/join session once; 
disable duplicate intent.
joining CONNECTED connected Mount live stage and 
publish/consume current 
snapshot.
connected QUALITY_LOW degraded Reduce media priority while
keeping resources usable.
<PARSED TEXT FOR PAGE: 26 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 26
From Event To Frontend responsibility
connected/degraded TRANSPORT_LOST reconnecting Freeze stage snapshot, begin
bounded backoff.
reconnecting RECOVERED connected/degraded Request authoritative latest 
snapshot and reconcile.
connected/degraded END_REQUESTED ending Confirm if teacher; commit 
end; stop new actions.
ending ENDED ended Flush summary, leave 
transports, route to 
summary/class.
any transitional FATAL failed Show scoped 
recovery/fallback without 
destroying context.
Appendix D. Performance and quality budgets
Metric Budget Release response when exceeded
Core shell bundle Monitor and prevent unreviewed 
growth; target <250 KB gzip shell+route
where practical.
Bundle diff blocks merge if material 
regression lacks approval.
LCP <2.5s representative target. Profile route data waterfall, fonts, 
preview images and JS before 
accepting regression.
INP <200ms representative target. Investigate long tasks/render cascades 
and large state subscriptions.
CLS <0.1. Reserve media/preview dimensions 
and avoid late layout injection.
Live reconnect Measured p50/p95; stage context must 
remain visible during attempts.
Treat regression as reliability bug, not 
cosmetic issue.
Accessibility No critical axe violations; keyboard 
path passes manual check.
Blocking for core routes.
Appendix E. Definition of done for frontend architecture
A frontend capability is architecturally complete only when its code has an explicit owner and module 
boundary, API data is typed and validated, loading/empty/error/retry behavior exists, role/permission 
behavior is enforced, accessibility semantics are present, performance implications are measured, 
analytics/diagnostics are wired where required, and automated tests cover the risk that would most 
damage the user journey. A screen that looks complete but bypasses these contracts is not production￾ready.
<PARSED TEXT FOR PAGE: 27 / 27>
KAKSHYA / FRONTEND TECHNICAL ARCHITECTURE SPECIFICATION
Technical Architecture v1.0 • Page 27
Final engineering standard Can a new engineer locate the code, understand the data authority, 
reproduce failure states, test the workflow and change one capability without accidentally breaking 
live teaching or another role? If not, the architecture is not finished.
