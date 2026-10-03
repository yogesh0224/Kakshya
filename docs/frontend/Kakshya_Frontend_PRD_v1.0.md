# Kakshya Frontend Product Requirements Document v1.0

> Repository-native text edition of the approved frontend specification. The source document was authored as a DOCX; this Markdown edition is committed for version control, review, and implementation reference.

Kakshya Frontend Product Requirements Document v1.0

KAKSHYA  /  FRONTEND PRODUCT REQUIREMENTS DOCUMENT
KAKSHYA
Frontend Product Requirements Document
Teacher-first hybrid classroom SaaS · Web application · v1.0
	
	
	
	


	Product promise  A teacher should be able to enter a class, understand what matters next, start teaching, reach the right material, present it, and continue the lesson without leaving the classroom or thinking about the underlying tools.


	Document field
	Value

	Document owner
	Product + Frontend Engineering

	Primary audience
	Product managers, frontend engineers, UI/UX designers, QA, accessibility, analytics, platform engineering

	Status
	Working product specification for frontend implementation

	Version
	1.0

	Target frontend stack
	React 18, TypeScript, Vite, Tailwind CSS, Lucide React; routing/server-state/testing additions defined in this PRD

	Source of truth
	Teacher-First Classroom Complete Product Design Guidelines v1.0 + approved Kakshya product decisions + current repository baseline

	Scope boundary
	Frontend product and engineering behavior; backend implementation details are represented only as interface/API expectations


This PRD converts the existing product-design specification into a buildable frontend contract. It preserves the teacher-first product model, the persistent class concept, the live Teaching Desk, reusable resources, hybrid sessions, low-bandwidth behavior, student simplicity, and explicit failure recovery. It also adds the engineering requirements that a SaaS frontend team needs in order to implement, review, test, instrument, ship, and maintain the product consistently.
A deliberate change is recorded in this version: the management experience no longer uses the earlier warm paper-and-pine visual palette as the default. The approved frontend direction is a clean neutral canvas with strong blue for navigation/information, green for start/success, red for urgent/destructive states, and amber for attention. The functional principles of the earlier design system remain in force. Live teaching remains a visually distinct focus mode.


Document contents
1. Executive summary and product intent
2. Frontend objectives, outcomes and non-goals
3. Users, jobs and critical journeys
4. Experience principles and visual direction
5. Information architecture and route model
6. Frontend architecture and engineering baseline
7. Global application shell and navigation
8. Design system and component contract
9. Teacher experience requirements
10. Live classroom requirements
11. Resource management requirements
12. Student experience requirements
13. Shared, settings and platform-operations requirements
14. State management, data contracts and API expectations
15. Loading, empty, error, offline and recovery behavior
16. Responsive and device requirements
17. Accessibility requirements
18. Performance and low-bandwidth requirements
19. Security and privacy requirements
20. Localization and Nepali-language requirements
21. Analytics and frontend instrumentation
22. Testing and QA strategy
23. Frontend delivery, environments and CI/CD
24. Release plan, milestones and quality gates
25. Definition of done and product acceptance
Appendix A. Complete route inventory
Appendix B. Component inventory
Appendix C. Frontend API/data model expectations
1. Executive summary and product intent
Kakshya is a teacher-first classroom web application for teachers who work across college sections, tuition groups, revision batches, and private classes. The frontend is not intended to behave like an institutional ERP. It is the persistent place where a class lives before, during, and after teaching. A teacher should be able to create a class with minimal setup, reuse teaching material across multiple groups, start a live session without copying meeting links, present and annotate resources during the session, return to the exact teaching position from a previous session, and leave students with the right materials afterward.
The core frontend differentiator is the combination of persistent class context and a resource-first live experience. In ordinary management views, the interface helps the teacher prepare, find, and organize what is needed next. When a session becomes live, the frontend shifts into a focused teaching mode in which the current teaching resource owns the largest visual area. Video, participants, questions, and controls remain available, but they do not compete with the material being taught.
For students, the interface intentionally removes most of the teacher-side complexity. A student should be able to answer five questions quickly: Is a class live now? What is next? What changed? What is due? What material can I access? The student experience is mobile-first and must remain understandable during weak connectivity.
	Frontend product standard  The right user must be able to understand where they are, know what matters, take the correct action with confidence, recover from failure, and continue teaching or learning without leaving the classroom.


1.1 What this PRD governs
This document governs all frontend behavior that users can directly experience: navigation, page hierarchy, routes, responsive layouts, interaction patterns, component states, live-class transitions, upload and processing feedback, local and server-state handling, accessibility, localization, low-bandwidth behavior, analytics events, error recovery, and release quality. It is not a visual moodboard. Every requirement should be implementable, testable, and reviewable in the browser.
Backend persistence, identity providers, file-conversion services, real-time video infrastructure, notification delivery, and database design are outside the implementation scope of this document. However, the frontend depends on them. Therefore this PRD specifies the data and state contracts that those services must expose so that the UI does not invent behavior or hide failure.
2. Frontend objectives, outcomes and non-goals
2.1 Primary objectives
The first objective is teaching continuity. The frontend must reduce the number of times a teacher has to leave the product, search a local folder, open another application, copy a meeting link, or recreate a teaching setup. The strongest measure of success is not the number of features on a dashboard; it is whether a teacher can keep the class moving with minimal interruption.
The second objective is reusable teaching memory. A resource should become more valuable after it is used. The frontend must remember where the teacher last taught from, which classes use the resource, what bookmarks exist, whether it is class-visible or present-only, and whether it has been used in a live session. This creates continuity across semesters and groups without turning the product into general-purpose cloud storage.
The third objective is student clarity. Student pages should present a small number of high-confidence actions. Joining a live class, opening a shared resource, checking an assignment, or returning to the teacher’s live page must never require the student to understand the teacher’s resource-management model.
2.2 Frontend success outcomes
	Outcome
	Frontend interpretation
	Target evidence

	Fast teacher activation
	A new teacher can create a class, add a resource, invite students and start a first session without institutional setup.
	Observed completion of the activation journey with low abandonment and no support intervention.

	Low live-class friction
	Starting and joining live class should not require manual meeting-link handling.
	start_success/join_success rates; low provider-connect failure; time from class page to live room.

	Resource reuse
	The same uploaded resource can be used across classes and sessions without duplicate upload.
	resource_uploaded → shared_to_second_class → presented_again funnel.

	Teaching continuity
	Switching resource, opening whiteboard, returning to a PDF, or reconnecting does not lose the teaching position.
	time_to_switch_resource, reconnect success, stage state preserved.

	Student clarity
	Students can find live, next, due and available content with minimal navigation.
	student live join, resource open and assignment completion rates; usability tests.

	Production quality
	Core routes are accessible, responsive, instrumented and resilient before release.
	WCAG 2.2 AA checks, route QA matrix, error/offline states, performance budgets.


2.3 Explicit non-goals
The frontend must resist scope that changes the product category. Payroll, transport, admissions, HR, finance, school-wide administration, and parent portals are not part of the frontend MVP. They would force the navigation, permissions, and information architecture to optimize around institutional administration instead of teaching.
Kakshya is also not intended to become a Google Drive clone, a PowerPoint editor, a social network, a video-infrastructure product, an analytics platform, or an AI showcase. The frontend may preview, present, annotate, bookmark and share resources, but it should not become a full document-authoring suite. Communication stays attached to classes, sessions, announcements and assignments. AI can be added only where a validated workflow benefits from it; it should not dictate the page hierarchy.
3. Users, jobs and critical journeys
3.1 Teacher
The teacher is the primary operator of the product and the primary desktop user. A teacher may teach several classes across different colleges and also run private tuition groups. The frontend must therefore treat a class as teacher-owned rather than institution-owned. Institution, department and subject metadata may be captured when useful, but they cannot be mandatory prerequisites for creating or using a class.
The teacher’s recurring jobs are to understand what happens next, start teaching quickly, reach prepared material, reuse existing resources, invite or manage students, publish a short update, create lightweight assignments, review what happened in previous sessions, and recover when a resource, provider or network fails. The interface should privilege these actions over administration.
3.2 Student
The student is primarily a mobile user. Student identity must not depend on having an email address. The frontend should support class-code or link-based joining and should remain usable when a student’s device has limited storage or intermittent connectivity. Student navigation must be simpler than teacher navigation and should not expose teacher-only concepts such as private resources, provider configuration or resource-sharing rules.
3.3 Support and platform operations
Support users require a separate high-density operational experience for account lookup, moderation and safety, incident tools, and audit history. These routes are intentionally outside normal teacher/student navigation. Their existence must never cause platform-wide controls to leak into classroom pages, and support access to classroom data must be auditable.
3.4 Critical end-to-end journeys
	Journey
	Required frontend continuity

	Teacher activation
	Create account → create first class → upload or add first resource → invite students → start first session.

	Reuse a teaching resource
	Open library → choose existing resource → share to another class → add to Today’s Desk → present during class.

	Start live teaching
	Open class → run pre-live check → start session → present resource → annotate → switch resource/whiteboard → return to original resource → end session.

	Student participation
	Join class once → see live/next state → join live session → follow teacher → raise hand/ask question → open shared material after class.

	Failure recovery
	Network degrades or preview fails → preserve current stage position → explain what remains working → reconnect/retry without losing class context.

	Assignment flow
	Teacher creates assignment → student sees due item → opens instructions → uploads/text response → submits → sees confirmation/status.


4. Experience principles and visual direction
The frontend must feel like a professional teaching workspace, not a generic SaaS admin dashboard. The interface should be spacious without wasting space, visually confident without becoming decorative, and readable for long teaching sessions. The current management direction uses a clean neutral canvas and saturated semantic accents. Blue communicates navigation and information, green communicates ready/start/success, red communicates urgent or destructive states, and amber communicates attention. These colors are semantic; class cards and file types should not receive arbitrary colors merely to make the interface look lively.
The product must avoid common template signals: rows of vanity KPI cards, giant inspirational greetings, decorative gradients, stock classroom imagery inside core product pages, excessive glassmorphism, colored icon squares with no state meaning, and equal-weight panels competing for attention. Page composition should be determined by the user’s job and the primary action. Live teaching deliberately becomes a different visual environment with dark supporting chrome around a bright presentation stage.
4.1 Experience principles
	Principle
	Frontend consequence

	Teacher-owned, not institution-owned
	A class may be a college section, tuition batch, revision group or private group. Institution metadata remains optional.

	Teaching first
	Administrative UI exists to support teaching; it cannot become the dominant shape of the product.

	Upload once, reuse everywhere
	A resource belongs to the teacher library and can be reused across classes without duplicate upload.

	One-tap live class
	After initial provider setup, Start class must not ask for a copied link or meeting ID.

	Resource-first live experience
	Teaching material is the stage. Video is secondary unless the teacher explicitly changes the mode.

	Hybrid by default
	Physical and online sessions use the same persistent class and session history.

	Student simplicity
	Students should quickly understand live, next, changed, due and available.

	Low bandwidth by design
	The UI explains degradation and preserves stage state while reducing media quality.

	Progressive disclosure
	Advanced settings remain in drawers, menus and settings rather than blocking the default flow.

	No vanity analytics
	A metric is shown only if it leads to a clear action or decision.


5. Information architecture and route model
The information architecture is intentionally shallow. Teacher global navigation owns only cross-class destinations. Once the teacher enters a class, class-specific functions move into a persistent class workspace with local navigation. Starting a live session removes the administrative navigation entirely and transitions the same class into focus mode. This prevents the live room from feeling like a different product and preserves the user’s mental model.
5.1 Application shells
	Shell
	Purpose and structure

	Auth shell
	Sign in, create account, join class, provider connection. No global navigation.

	Teacher shell
	Home/Today and cross-class destinations. Desktop-first with compact or expanded rail.

	Collection shell
	Classes, Library and Notifications. Header + search/filter + list/grid; no dashboard filler.

	Class workspace
	Class header + local navigation + context-aware content for Overview, Resources, Students, Assignments and Sessions.

	Live focus shell
	No global nav. Live top bar + optional Today’s Desk + stage + contextual rail + control dock.

	Student shell
	Mobile bottom navigation and minimal header; compact desktop equivalent.

	Settings shell
	Compact settings navigation + 680–760px form column.

	Support shell
	Dense search/filter + detail panel, desktop only.


5.2 Global navigation hierarchy
Teacher navigation is split into a primary and secondary group. Home, Classes and Library are the main cross-class destinations. Students, Assignments and Calendar may appear as secondary teaching-management destinations when those modules are enabled. Notifications and profile/settings are utilities. The product should not grow a long flat list of global links simply because new features exist; class-specific features belong inside the class workspace.
Student navigation should not exceed four primary destinations on mobile. Home, Classes and Tasks are the expected defaults, with Notifications/Downloads accessible as utility destinations. Support users receive a separate application shell and cannot navigate into ordinary classroom flows through the same global rail.
6. Frontend architecture and engineering baseline
The current repository baseline uses React 18, TypeScript, Vite, Tailwind CSS and Lucide React. This PRD keeps those choices and adds the application infrastructure required for a full SaaS frontend. The exact supporting libraries may be changed by engineering review, but the behavioral responsibilities in this section are mandatory.
	Concern
	Requirement

	Framework
	React with TypeScript. Components must be typed and composable; no untyped production feature code.

	Build
	Vite-based development and production build unless a future SSR requirement justifies migration.

	Styling
	Tailwind CSS with semantic design tokens exposed through configuration/CSS variables. Avoid scattered raw hex values in feature components.

	Routing
	Client-side router required before multi-page implementation. React Router is the default recommendation.

	Server state
	Use a dedicated server-state layer such as TanStack Query or an equivalent abstraction for caching, retry, invalidation, loading and mutation state.

	Local UI state
	Prefer component state for local behavior; use a small shared store/context only for cross-route/session state that genuinely requires it.

	Forms
	Typed form model with schema-based validation recommended; validation rules must match API contracts and support localization.

	Icons
	Single outlined icon family; Lucide remains the default.

	Testing
	Unit/component tests plus end-to-end tests for critical journeys. Storybook or equivalent component review environment is recommended.


6.1 Frontend code organization
The codebase should be organized by product domain rather than by page file size. Shared design-system primitives belong under a component system; teacher, class, live, resource, student and support features should own their routes, view models and feature-specific components. Generic helpers should not become a dumping ground for business behavior. A feature may depend on shared primitives and data clients, but shared code should not import feature modules.
	Requirement ID
	Requirement

	FE-ARCH-001
	All production routes must use a shared router configuration and route-level lazy loading for large domains such as live classroom, resource preview and platform operations.

	FE-ARCH-002
	Design tokens for color, spacing, radius, typography and motion must be centralized. Feature components may use semantic classes/tokens but must not introduce arbitrary one-off values without review.

	FE-ARCH-003
	API access must be mediated through typed client modules or hooks. React components must not construct ad hoc fetch calls throughout the tree.

	FE-ARCH-004
	Global providers must remain minimal. Authentication/session, routing, server-state client, locale, feature flags and live-session context are valid; page-specific state is not.

	FE-ARCH-005
	Feature flags must support hiding unfinished routes and enabling controlled rollout without leaving dead navigation items.


7. Global application shell and navigation
The shell establishes a stable spatial model before any page-specific content is rendered. The desktop teacher shell uses a compact expanded rail with clear grouping, a top utility area for search and account actions, and a content canvas that can grow without being squeezed by the navigation. The shell should feel persistent but visually quiet; the user’s current teaching context must dominate.
7.1 Search
Global search is a utility, not the homepage hero. On desktop it may be visible in the top bar as a compact command-style field. It must search across objects appropriate to the current role, such as classes, resources, students and assignments for teachers. Keyboard activation should be supported. On mobile it should open as a dedicated full-screen or command page rather than permanently consuming horizontal space.
7.2 Navigation behavior
	Requirement ID
	Requirement

	FE-NAV-001
	Active navigation must be indicated by more than color alone and remain obvious in high-contrast mode.

	FE-NAV-002
	Class-specific routes must preserve the current class context in the header and local navigation. Moving between class tabs must not reset unrelated class state unnecessarily.

	FE-NAV-003
	Starting a live session removes ordinary global navigation and transitions into the live focus shell. Ending a session lands on the session summary before returning to the class.

	FE-NAV-004
	Browser Back must behave safely. Full-screen previews, dialogs and drawers must not hijack Back in a way that exits the class unexpectedly.

	FE-NAV-005
	Deep links to a resource, assignment, session or support object must resolve to the correct role-aware shell and preserve return context when possible.


8. Design system and component contract
The design system is a product API between design and frontend engineering. Components are defined by behavior, states, responsive collapse, accessibility and content constraints—not by screenshots alone. Figma names, Storybook names and code component names should stay aligned wherever practical so that a designer’s “Resource / Row / Processing” has an obvious engineering counterpart.
8.1 Visual tokens
Management surfaces use a neutral cool canvas and white working surfaces. The palette must remain semantic and sufficiently saturated to create clear hierarchy without turning every object into a colored card. Blue is the default navigation/information accent, green is reserved for positive readiness and start actions, red for urgent/destructive states, and amber for attention. Live mode uses dark chrome with a bright resource stage. The implementation should expose these as semantic variables so the palette can evolve without rewriting components.
8.2 Typography, density and spacing
Typography must separate class identity, time, teaching context, resource metadata and actions. The product must not solve hierarchy by making every heading bold. Page titles, section titles, labels and metadata require distinct sizes and weights. Teacher desktop layouts should support professional information density; student mobile layouts should increase touch targets and simplify competing information. Devanagari must be tested for clipping and line-height, so fixed heights cannot assume Latin glyph metrics.
8.3 Component state completeness
A component is not production-ready if design or code shows only its ideal state. Buttons require hover, focus, pressed, disabled and loading where relevant. Inputs require label, helper, validation, error and disabled states. Resource rows require uploading, processing, ready, failed, offline-cached and permission variants. Live controls require connected, disconnected, active, muted, unavailable and permission-blocked behavior. Every state must be visible in design review and testable in Storybook or an equivalent isolated environment.
	Component family
	Minimum frontend components

	Actions
	Primary, secondary, ghost, danger and icon buttons; menus; optional split action.

	Inputs
	Text, textarea, combobox/select, checkbox, radio, toggle, date/time, file upload, class code.

	Navigation
	Global rail, bottom nav, local class tabs, command search, breadcrumb only when hierarchy is not obvious.

	Content
	Class row/card, resource row/tile, roster row, assignment row, session row, announcement, notification.

	Feedback
	Inline alert, banner, toast, skeleton, empty, error, offline/reconnecting, permission and progress.

	Overlays
	Modal, drawer, popover, tooltip, bottom sheet and command palette.

	Teaching
	Live top bar, Today’s Desk, stage, presenter toolbar, annotation toolbar, participant rail, control dock and follow indicator.

	Resource
	PDF/slide/image/video previewers, bookmark controls, visibility control, processing queue and share-to-classes picker.


9. Teacher experience requirements
Teacher pages use the desktop-first management shell and prioritize teaching decisions. They should not behave like separate mini-products; class continuity, resource reuse and the next teaching action must remain visible across the domain. Each page below inherits the global loading, error, offline, accessibility and analytics requirements defined later in this PRD.
9.1 Teacher Home
The page is not a dashboard of totals. It is a day-oriented teaching workspace. The next class is the dominant region and must show when/where it happens, class identity, continuation point from the previous lesson, prepared resources and one clear Start class action. The schedule follows, then only attention items that require action and a compact class switcher. Search, calendar and notifications remain utilities rather than content heroes.
	Dimension
	Requirement

	Primary user
	Teacher

	User job
	Know what needs teaching or attention next.

	Primary action
	Start next class

	Mandatory states
	No classes; no schedule; class live now; provider not connected; offline cached home.


9.2 Classes
Use a collection shell with search and lightweight filters. Active classes appear first and archived classes are separate. A class item should expose the class name, optional institution/subject context, next session, student count and a context menu without becoming a mini-dashboard. Small/private tuition groups must look equally valid as formal college sections.
	Dimension
	Requirement

	Primary user
	Teacher

	User job
	Find, open, create or archive a class.

	Primary action
	Create class / Open class

	Mandatory states
	Empty; no results; archived; live; unscheduled.


9.3 Create / Edit Class
Use a single-column form. Class name is the only essential identity field. Subject, institution and schedule are optional and must not block class creation. Provider connection and student invitation should be deferred to later steps unless the user explicitly wants them. The form should explain what will happen after creation and preserve entered data after recoverable errors.
	Dimension
	Requirement

	Primary user
	Teacher

	User job
	Create a useful class with minimum setup.

	Primary action
	Create class

	Mandatory states
	Validation; save error; duplicate-name hint only when meaningful.


9.4 Class Overview
The overview is a continuity surface: next/latest session, where teaching last stopped, important announcement, recent resources and a lightweight student summary. It should not repeat every tab’s full content. When the class is live, Join/Return to class replaces ordinary start actions.
	Dimension
	Requirement

	Primary user
	Teacher

	User job
	Understand what is happening now or next in this class.

	Primary action
	Start class

	Mandatory states
	Live now; no schedule; no resources; first class; offline.


9.5 Class Resources
Resources are sorted around teaching use rather than folder depth. Recent and last-used resources should be easy to reach; visibility and present/share actions must be visible without opening a separate settings page. Preview may appear alongside the list on desktop and as full-screen on smaller screens.
	Dimension
	Requirement

	Primary user
	Teacher

	User job
	Reach, present or add materials for this class.

	Primary action
	Present / Add resource

	Mandatory states
	Uploading; processing; failed; empty; no results; permission conflict.


9.6 Class Students
The page must make class access simple through link, code and QR options. The roster should support search and membership actions without becoming a student information system. Attendance may be surfaced as a shortcut or session context, but detailed institutional records are not the goal.
	Dimension
	Requirement

	Primary user
	Teacher

	User job
	See class membership and manage joins.

	Primary action
	Invite students

	Mandatory states
	No students; pending joins; removed student; search empty.


9.7 Class Assignments
Active work appears before closed work. Assignment rows show title, due timing, submission status and associated resources. Creation should use a focused form/drawer and should not introduce a full gradebook.
	Dimension
	Requirement

	Primary user
	Teacher

	User job
	Create and review lightweight student work.

	Primary action
	Create assignment

	Mandatory states
	No assignments; draft; active; due soon; closed.


9.8 Class Sessions
Use a chronological list or timeline. Each session shows date/time, online/physical mode, attendance summary, resources used and session notes. Interrupted sessions and unpublished outputs must be distinguishable from completed sessions.
	Dimension
	Requirement

	Primary user
	Teacher

	User job
	Review what happened in previous sessions.

	Primary action
	Open session record

	Mandatory states
	No sessions; interrupted; unpublished materials.


9.9 Announcements
The composer stays short and class-scoped. Teachers may attach a resource and optionally mark an announcement important. History should remain readable and should not turn into threaded social conversation.
	Dimension
	Requirement

	Primary user
	Teacher

	User job
	Post a short class update without creating a chat product.

	Primary action
	Post announcement

	Mandatory states
	Empty; send failure; pending/scheduled only if later enabled.


10. Live classroom requirements
Live teaching uses a focus shell that deliberately removes ordinary administrative navigation. Starting a session is a mode transition inside the current class. The frontend owns the teaching experience even if a managed third-party or platform service provides underlying real-time media. The live interface must remain coherent when video degrades, a document conversion fails, or a student joins late.
10.1 Pre-live Check
Show class identity, microphone/camera preview, device selectors, provider/connection status and a concise Today’s Desk preview. Permission errors must name the blocked capability and provide a recovery action. Low bandwidth should be detected and explained before start rather than discovered after students join.
	Dimension
	Requirement

	User job
	Verify devices, provider connection and prepared material before going live.

	Primary action
	Start live class

	Core state expectation
	Stage context and class identity must survive loading, provider or network transitions.


10.2 Live Teaching Desk
This is the defining teacher workflow. The presentation stage receives the majority of the viewport. Today’s Desk exposes only a small set of prepared resources; the participant/Q&A rail remains secondary and collapsible. The bottom or contextual control dock keeps mic, camera, present, whiteboard, screen share and more actions spatially stable.
	Dimension
	Requirement

	User job
	Teach without leaving the classroom.

	Primary action
	Present / Continue teaching

	Core state expectation
	Stage context and class identity must survive loading, provider or network transitions.


10.3 Presenter Stage
PDFs, slides and images render in a bright stage with page/slide controls, fit/zoom, bookmark and pointer. The UI must always distinguish private preview from presented state. Switching resource should not flash a blank screen or expose teacher-private content.
	Dimension
	Requirement

	User job
	Control exactly what students see.

	Primary action
	Navigate / present resource

	Core state expectation
	Stage context and class identity must survive loading, provider or network transitions.


10.4 Annotation Mode
Annotations are a separate layer. Pen, highlighter, arrow, text, eraser and undo/redo are sufficient for MVP. Exiting annotation must return to the same page/zoom. Reconnection must preserve unsynced annotation state locally until it can be synchronized or explicitly discarded.
	Dimension
	Requirement

	User job
	Mark over teaching material without modifying the source.

	Primary action
	Annotate

	Core state expectation
	Stage context and class identity must survive loading, provider or network transitions.


10.5 Whiteboard
Whiteboard is part of the same live stage, not a separate app. It should support basic drawing, shapes/text, erase, undo/redo, additional pages and saving a snapshot. Switching back restores the previously presented resource and position.
	Dimension
	Requirement

	User job
	Explain freely and return to the prior resource.

	Primary action
	Draw / return

	Core state expectation
	Stage context and class identity must survive loading, provider or network transitions.


10.6 Participants & Q&A
The rail shows teacher preview, raised hands/questions and the student list. It is not a social chat feed. Participant controls must respect permissions and remain secondary to the stage.
	Dimension
	Requirement

	User job
	Monitor class presence and questions without losing teaching focus.

	Primary action
	Respond / manage hand

	Core state expectation
	Stage context and class identity must survive loading, provider or network transitions.


10.7 Screen Share / External Mode
Before broadcasting, show a source picker and preview where technically possible. While sharing, a persistent indicator must state what is being shared and provide a clear Stop share action. Stopping share returns to the previous Teaching Desk state.
	Dimension
	Requirement

	User job
	Show content not stored in Kakshya.

	Primary action
	Share selected source

	Core state expectation
	Stage context and class identity must survive loading, provider or network transitions.


10.8 Reconnecting / Degraded Network
The stage should remain visible using the last known state. The frontend progressively reduces participant video, then preserves teacher audio, stage state/annotations and text/Q&A. The message must say what is still working, such as “Reconnecting — presentation remains on page 14.”
	Dimension
	Requirement

	User job
	Keep the class understandable during connectivity problems.

	Primary action
	Reconnect / continue

	Core state expectation
	Stage context and class identity must survive loading, provider or network transitions.


10.9 End Session Summary
Summarize attendance, resources/pages used, whiteboard snapshots and optional teacher notes. The teacher chooses which outputs become class-visible. Unsynced annotations or failed publishes must be resolved before the UI claims the session is fully saved.
	Dimension
	Requirement

	User job
	Close class and preserve useful context.

	Primary action
	Finish and publish selected items

	Core state expectation
	Stage context and class identity must survive loading, provider or network transitions.


11. Resource management requirements
Resource behavior is a central frontend differentiator. A resource is not merely a file object; it carries teaching context, visibility, processing state, class relationships, bookmarks and last-used position. The frontend must make those states understandable without building a general file-management application.
11.1 Teacher Library
The library is teaching memory, not a folder tree. Search, recent usage, subject/context filters and last-used information matter more than deep folder hierarchy. Desktop may use list plus preview; mobile should prioritize a simple list.
	Dimension
	Requirement

	User job
	Find reusable teaching material quickly.

	Primary action
	Open / Present / Upload

	Frontend emphasis
	Reuse, preview, teaching context and clear permission state.


11.2 Resource Detail
Large preview is primary. Metadata, visibility, classes using the resource, bookmarks and recent teaching position support reuse. Preview failures must not hide the metadata/actions that remain valid.
	Dimension
	Requirement

	User job
	Preview a resource and understand how it is used.

	Primary action
	Present / Share

	Frontend emphasis
	Reuse, preview, teaching context and clear permission state.


11.3 Upload & Processing
Support drag/drop and file selection, background queue, progress, retry/cancel and processing states. A successful byte upload is not the same as a resource being ready; conversion/security failures must be represented separately.
	Dimension
	Requirement

	User job
	Add material without blocking ongoing work.

	Primary action
	Upload

	Frontend emphasis
	Reuse, preview, teaching context and clear permission state.


11.4 Share to Multiple Classes
Show the resource context, searchable class multi-select and visibility choice. Already-shared classes should be clear, and sharing must not silently change permissions in existing classes.
	Dimension
	Requirement

	User job
	Reuse one resource without duplicate upload.

	Primary action
	Share

	Frontend emphasis
	Reuse, preview, teaching context and clear permission state.


11.5 Resource Permissions
Use plain-language options: teacher-private, present-only, class-visible and downloadable. Each option must explain what students can do. If download is restricted by licensing or file policy, explain the constraint.
	Dimension
	Requirement

	User job
	Control whether students may view or download.

	Primary action
	Save visibility

	Frontend emphasis
	Reuse, preview, teaching context and clear permission state.


11.6 Resource Search
Search should prioritize relevance and recent class context. Offline search may return cached partial results and must state that limitation.
	Dimension
	Requirement

	User job
	Locate material by name, subject, type or recent use.

	Primary action
	Open result

	Frontend emphasis
	Reuse, preview, teaching context and clear permission state.


11.7 Present-only Student State
During class, the student sees the resource normally with a present-only label where appropriate. After class, attempts to reopen from a session record explain that the teacher did not share the file rather than presenting a generic permission error.
	Dimension
	Requirement

	User job
	Understand that the material is visible during teaching but unavailable afterward.

	Primary action
	Follow teacher

	Frontend emphasis
	Reuse, preview, teaching context and clear permission state.


11.8 Bookmarks / Resume Teaching
Resource detail and preview should expose teacher bookmarks and “Last taught at…” state. New resource versions must handle invalidated page references gracefully and ask the teacher to update bookmarks when necessary.
	Dimension
	Requirement

	User job
	Return to meaningful pages or slides quickly.

	Primary action
	Resume at bookmark

	Frontend emphasis
	Reuse, preview, teaching context and clear permission state.


12. Student experience requirements
Student pages are deliberately simpler than teacher pages. Mobile is the reference device, and the UI must remain usable with one hand, limited data, intermittent connectivity and potentially shared devices. The frontend should not expose teacher-private resources, provider setup, resource-sharing controls or complex class administration.
12.1 Student Home
Only show LIVE NOW when relevant, followed by up-next, classes and due/recent content. This is a mobile-first chronological stack; it should not mirror the teacher dashboard.
	Dimension
	Requirement

	User job
	Know what is live now and what happens next.

	Primary action
	Join live class

	Responsive baseline
	Mobile-first; desktop remains available without adding teacher complexity.


12.2 Student Classes
A simple list sorted by live, upcoming and recent context. Teacher name and live state are more useful than administrative metadata.
	Dimension
	Requirement

	User job
	Find and open a class.

	Primary action
	Open class

	Responsive baseline
	Mobile-first; desktop remains available without adding teacher complexity.


12.3 Student Class Overview
Prioritize join if live; otherwise surface next session, newest important announcement, recent resources and the nearest due assignment.
	Dimension
	Requirement

	User job
	See live/next session, latest announcement, material and due work.

	Primary action
	Join / Open latest resource

	Responsive baseline
	Mobile-first; desktop remains available without adding teacher complexity.


12.4 Student Resources
Recent/downloaded resources should be easy to reach. Permission state and offline availability must be explicit. Present-only resources are not shown as ordinary downloadable files.
	Dimension
	Requirement

	User job
	Open material the teacher shared.

	Primary action
	Open resource

	Responsive baseline
	Mobile-first; desktop remains available without adding teacher complexity.


12.5 Student Assignments
Group due soon, active and submitted/past. Status language must be plain and must not rely only on color.
	Dimension
	Requirement

	User job
	See due work and submission state.

	Primary action
	Open assignment

	Responsive baseline
	Mobile-first; desktop remains available without adding teacher complexity.


12.6 Assignment Submission
Keep instructions, referenced resources and response area together. Drafts should survive navigation and, where feasible, temporary offline state. Upload and final submission are distinct states.
	Dimension
	Requirement

	User job
	Submit text/file work with confidence.

	Primary action
	Submit assignment

	Responsive baseline
	Mobile-first; desktop remains available without adding teacher complexity.


12.7 Live Join
Show class and teacher identity, microphone/camera choice where allowed, connection state and a single join action. If the class has not started, show a waiting state rather than an error.
	Dimension
	Requirement

	User job
	Enter the correct live class with minimal friction.

	Primary action
	Join class

	Responsive baseline
	Mobile-first; desktop remains available without adding teacher complexity.


12.8 Live Stage
Presentation dominates the screen. A small teacher video, connection state, follow toggle, raise-hand/question controls and a bottom sheet for resources/Q&A remain secondary. If the student browses independently, one action returns to the teacher’s current page.
	Dimension
	Requirement

	User job
	Follow what the teacher is teaching.

	Primary action
	Follow teacher / Raise hand

	Responsive baseline
	Mobile-first; desktop remains available without adding teacher complexity.


12.9 Downloads / Offline
Show downloaded files, size/date, update status and remove-local-copy action. Storage-full and newer-version states must explain the next step.
	Dimension
	Requirement

	User job
	Access approved material without repeated data use.

	Primary action
	Open downloaded material

	Responsive baseline
	Mobile-first; desktop remains available without adding teacher complexity.


13. Shared, settings and platform-operations requirements
13.1 Notifications
Group by Today/Earlier. Unread state is clear; repetitive events should be grouped rather than flooding the list. Desktop may use a drawer for quick review, but the full page remains available.
	Primary user
	Primary action

	Teacher / Student
	Open relevant object


13.2 Global Search
Command/search surface with recent results and category grouping. Keyboard navigation on desktop; full-screen page on mobile. Offline mode clearly labels partial cached results.
	Primary user
	Primary action

	Teacher / Student
	Open result


13.3 Profile & Account
Identity, contact and security/session management. Verification-required states must be explicit; account-destructive actions require confirmation and consequence copy.
	Primary user
	Primary action

	Teacher / Student
	Save changes


13.4 Preferences
Notification defaults, live defaults, downloads and accessibility/reduced-motion preferences. Settings should be grouped by outcome rather than technical subsystem.
	Primary user
	Primary action

	Teacher / Student
	Save preferences


13.5 Language & Locale
Interface language plus date/time/numeral preference with preview. Translation fallback must never expose raw localization keys.
	Primary user
	Primary action

	Teacher / Student
	Apply language


13.6 Help & Support
Contextual help, system status and issue reporting. Do not force a chatbot takeover. Offline help may use a cached subset.
	Primary user
	Primary action

	Teacher / Student
	Search help / Contact support


13.7 Account Lookup
Desktop-only dense search with explicit support-context banner and restricted-data handling.
	Primary user
	Primary action

	Support
	Open support context


13.8 Moderation / Safety
Show only evidence required for the case, action history and resolution controls. Unrelated classroom data stays hidden.
	Primary user
	Primary action

	Support
	Resolve / escalate


13.9 Incident Tools
Active incident, affected service, timeline and mitigation. Stale status must be distinguishable from an actively updated incident.
	Primary user
	Primary action

	Support
	Update incident


13.10 Audit Log
Filterable dense list with actor, action, target and time plus a detail drawer. Retention boundaries must be visible.
	Primary user
	Primary action

	Support/Admin
	Filter / inspect event


14. State management, data contracts and API expectations
Frontend state must be separated by lifetime. Component-local state covers temporary interaction such as an open popover. Server state covers classes, resources, assignments, roster, sessions and permissions. Live-session state has a shorter, real-time lifetime and must preserve the current stage, resource position, participant state, connection quality and unsent local changes. Authentication and locale are application-wide state. Treating all of these as one global store would make recovery and invalidation difficult.
14.1 Server-state rules
	Requirement ID
	Requirement

	FE-DATA-001
	Every API-backed screen must expose loading, success, empty and error states independently. A page may show cached content while a background refresh is in progress.

	FE-DATA-002
	Mutations such as create class, share resource, submit assignment and save permissions must expose pending, success and failure states. The UI must not optimistically claim irreversible success without a rollback strategy.

	FE-DATA-003
	Entity identifiers must be stable and route-safe. Display names must never be used as unique keys in URLs or caches.

	FE-DATA-004
	Lists that may grow significantly must define pagination or cursor behavior even if the first implementation uses a small mock dataset.

	FE-DATA-005
	Permission and visibility fields are part of the resource data contract, not UI-only state.

	FE-DATA-006
	Live stage state must have a monotonic session/event version or equivalent mechanism so reconnecting clients can determine the latest teacher state.


14.2 Core frontend entities
	Entity
	Minimum frontend fields

	User
	id, role, displayName, avatar, contact/verification flags, locale, preferences.

	Class
	id, name, subject?, institution?, schedule?, joinCode, teacher, studentCount, liveState, archived.

	Session
	id, classId, start/end, mode, status, provider state, attendance summary, resources used, notes, sync state.

	Resource
	id, ownerId, name, type, processingState, preview metadata, visibility, downloadable, class relationships, lastUsed, lastPosition, bookmarks.

	Assignment
	id, classId, title, instructions, dueAt, status, resource refs, submission summary.

	Submission
	id, assignmentId, studentId, draft/submitted state, files/text, submittedAt, sync state.

	Announcement
	id, classId, author, content, importance, resource refs, createdAt.

	Notification
	id, userId, type, object ref, read state, createdAt, grouped key.

	Live participant
	userId, displayName, presence, handRaised, mic/camera state where exposed, connection state.


14.3 API contract expectations
The frontend requires APIs to return machine-readable error codes in addition to human-facing fallback messages. The UI needs to distinguish authentication expiry, permission denial, resource processing failure, rate limit, invalid file, provider disconnect, network timeout and validation error because each has a different recovery path. A generic 500 mapped to “Something went wrong” is not sufficient for core workflows.
Live and processing flows need status endpoints or subscriptions that expose progress and terminal failure. Upload completion cannot be treated as preview readiness. Provider connection status must be queryable before the pre-live check. Session end must return enough status to know whether annotations, snapshots and publishing choices are fully synchronized or still pending.
15. Loading, empty, error, offline and recovery behavior
Failure behavior is part of the product, not a QA afterthought. Every route and reusable component must define the states that can occur because the product operates around files, real-time media, permissions and unreliable connectivity. The frontend must preserve context whenever possible. A failure message that removes the user’s current class, page or draft is itself a product failure.
	State
	Required behavior

	Loading
	Use skeletons that reflect the final structure. Do not block the entire application with a spinner unless the user cannot safely continue without the data.

	Empty
	Explain why the area is empty and provide the single best next action. Empty states do not require decorative illustrations.

	No results
	Keep the user’s query/filter visible and offer a clear reset. Do not make no-results look like a first-time empty state.

	Error
	Explain what failed, what remains safe, and what the user can do now. Retry should target the failed operation instead of refreshing the whole app when possible.

	Offline
	State what is still available from cache, which actions will queue, and which actions require connectivity.

	Reconnecting
	Preserve stage or page context and describe it explicitly. Avoid modal interruption unless continuing would be misleading.

	Permission denied
	Name the resource/capability and who controls access. For present-only material, explain that the teacher did not share it for later access.

	Processing
	Show determinate progress when known. Allow navigation and background processing; do not trap the user on the upload screen.

	Success
	Confirm meaningful completion. Avoid noisy toasts for every autosave.

	Archived/deleted
	Differentiate recoverable archive from irreversible deletion and show the consequence before destructive confirmation.


16. Responsive and device requirements
Responsive design is role-aware, not a process of shrinking desktop layouts. Teachers need dense preparation and live-teaching controls on laptops and desktops. Students need a mobile-first hierarchy. The same feature may therefore use different component arrangements and interaction patterns by role and device while preserving the same underlying data and actions.
	Viewport
	Grid / behavior
	Primary use

	≥1440px
	12-column; wide teacher workspace; live stage with both contextual rails where useful.
	Teacher desktop / live teaching

	1280–1439px
	12-column; tighter margins; management two-column layouts remain.
	Teacher laptop/desktop

	1024–1279px
	12-column or adaptive; one live contextual rail open at a time; stage remains ≥60% width.
	Laptop / tablet landscape

	768–1023px
	8-column; teacher live becomes stage + bottom dock; rails become drawers.
	Tablet

	600–767px
	4-column; management becomes single-column; larger touch targets.
	Large mobile / small tablet

	<600px
	4-column; student-first bottom nav; full-width sheets and forms.
	Student mobile


	Requirement ID
	Requirement

	FE-RESP-001
	No core route may require horizontal page scrolling at supported breakpoints. Horizontal scrolling is permitted only inside intentional components such as local tabs or wide document canvases with explicit controls.

	FE-RESP-002
	Teacher advanced annotation and multi-rail live controls may be labeled desktop-optimized below 768px, but basic join/monitor/present control must remain available.

	FE-RESP-003
	Student live presentation should occupy approximately 55–70% of the mobile viewport, with resources and Q&A in a bottom sheet.

	FE-RESP-004
	At 200% browser zoom, primary actions and content remain reachable without clipping.


17. Accessibility requirements
Kakshya targets WCAG 2.2 AA for all core flows. Accessibility is especially important in a teaching product because live controls, document presentation and time-sensitive actions can become unusable if they rely on hover, color alone or precise pointer movement. Accessibility acceptance belongs in feature Definition of Done, not a later remediation project.
	Requirement ID
	Requirement

	FE-A11Y-001
	All core navigation, dialogs, resource lists, presentation controls, page/slide navigation and annotation tools must be keyboard reachable and operable where the underlying interaction allows it.

	FE-A11Y-002
	Visible focus indicators must meet contrast requirements on light management surfaces and dark live chrome.

	FE-A11Y-003
	State must never be communicated by color alone. Live, due, offline, muted and selected states require text, iconography or both.

	FE-A11Y-004
	Interactive targets are at least 44×44 CSS pixels on student/mobile flows. Teacher desktop icon controls may render smaller visually but must retain an equivalent hit area.

	FE-A11Y-005
	Captions/transcripts are surfaced when the live provider supports them. The frontend must not hide provider caption state.

	FE-A11Y-006
	Images/figures shared beyond a live-only moment require an alt-text workflow or a documented accessibility fallback.

	FE-A11Y-007
	prefers-reduced-motion must remove nonessential translation and suppress live-state pulsing; core state change remains immediate and understandable.

	FE-A11Y-008
	Forced-colors/high-contrast mode must preserve focus, selection and critical live/destructive actions.


18. Performance and low-bandwidth requirements
Performance directly affects teaching continuity. The frontend should prioritize the stage, teacher audio and current resource metadata before secondary video tiles, historical content or decorative previews. File-heavy and live-class routes must use code splitting and lazy loading so the homepage does not pay the cost of PDF renderers, annotation engines or video provider SDKs.
	Area
	Target / behavior

	Core Web Vitals
	Target LCP <2.5s, INP <200ms and CLS <0.1 on representative production hardware/network; exceptions require documented investigation.

	Initial JS
	Keep management shell lean through route/domain code splitting. Large document/live libraries load only on demand.

	Images/previews
	Lists use generated thumbnails/previews; never download full PDFs just to display a resource row thumbnail.

	Caching
	Cache recent classes, resources, current session metadata and approved offline downloads according to privacy rules.

	Live degradation
	Reduce participant video before teacher audio; preserve stage state/annotations before secondary media.

	Uploads
	Background upload and processing continue without blocking navigation; progress is visible globally or in a persistent queue.

	Motion
	No autoplaying previews or decorative loops in resource lists. Motion budgets remain short and respect reduced-motion.


19. Security and privacy requirements
The frontend cannot provide security by itself, but it can prevent accidental disclosure and must respect server-side authorization. Teacher-private resources must never appear in student search, suggestions, route prefetches or cached student views. Present-only resources must be distinguishable from downloadable resources so that presentation does not imply redistribution permission.
	Requirement ID
	Requirement

	FE-SEC-001
	All authorization decisions are enforced by the backend, but the frontend must render role/permission-aware navigation and avoid offering actions known to be disallowed.

	FE-SEC-002
	Sensitive tokens, meeting credentials and private resource URLs must not be stored in localStorage when a safer session mechanism is available.

	FE-SEC-003
	Private resource previews and student data should not be prefetched into contexts where the current role cannot access them.

	FE-SEC-004
	Screen sharing must show an explicit “You are sharing” state and, where technically possible, preview the source before broadcast.

	FE-SEC-005
	Student mic/camera state is always visible to the student. The UI may not silently enable capture.

	FE-SEC-006
	Support/admin access must display a support-context banner and every sensitive action must be auditable server-side.

	FE-SEC-007
	Destructive actions name their downstream effect before final confirmation. Generic “Are you sure?” copy is insufficient.


20. Localization and Nepali-language requirements
English and Nepali are first-class frontend languages from the start. Text must not be embedded inside UI images, icons or canvas-only controls. Layouts must support approximately 30–40% text expansion without clipping. Devanagari glyphs often need different line-height and vertical metrics than Latin text, so controls must be tested with real Nepali strings rather than relying on English placeholders.
Date/time formatting is locale-aware. The application may support BS display if product validation confirms the requirement, but a single workflow must not unpredictably mix calendars. Student identity and joining flows must remain valid without email. Numeral preference may follow locale settings while class codes, verification codes and times remain unambiguous.
	Requirement ID
	Requirement

	FE-I18N-001
	All user-facing strings live in a localization layer with stable keys and fallback language behavior.

	FE-I18N-002
	Dynamic content uses parameterized messages rather than string concatenation that breaks Nepali word order.

	FE-I18N-003
	Layout QA includes English and Nepali at every supported breakpoint for navigation, buttons, forms and live controls.

	FE-I18N-004
	Error messages returned from APIs are mapped to localized frontend copy using stable error codes; raw backend messages are not shown by default.


21. Analytics and frontend instrumentation
Instrumentation exists to understand whether users can complete teaching and learning jobs, not to decorate the product with analytics. Events should capture meaningful journey transitions, failures and time-to-action. Event schemas must be stable, versioned and privacy-conscious. Free-text teaching content, private filenames or student-sensitive data should not be sent to analytics unless explicitly justified and governed.
	Journey
	Key frontend events / measures

	Teacher activation
	class_created → resource_added → first_student_joined → first_session_started

	Resource reuse
	resource_uploaded → shared_to_second_class → added_to_desk → presented_again

	Live reliability
	preflight_pass/fail, start_success/fail, join_success/fail, reconnect, stage_load, session_completed

	Teaching continuity
	resource_switch_duration, whiteboard_opened, returned_to_resource, failed_preview, external_navigation_needed

	Student activation
	class_joined → class_opened → live_joined or resource_opened

	Assignments
	assignment_created → viewed → draft_saved → submitted → feedback_viewed when later supported

	Support burden
	upload_failure, provider_connect_failure, permission_denied, join_confusion, repeated reconnect


Every event must define actor role, object identifiers, timestamp and minimal context needed to analyze the journey. Frontend instrumentation must not block the user action if analytics fails.
22. Testing and QA strategy
The frontend testing strategy combines isolated component verification, integration behavior and end-to-end product journeys. The goal is not maximal test count; it is high confidence around teaching continuity, permissions, file states and live-class transitions. Critical journeys must be automated at the browser level because many failures occur at route boundaries and state transitions rather than inside a single component.
	Layer
	Responsibility

	Static/type checks
	TypeScript strictness, linting, formatting and build validation.

	Component tests
	Buttons, inputs, visibility controls, resource rows, status components, live controls and accessibility behavior.

	Integration tests
	Class tabs, upload queue, resource share flow, assignment forms, query/mutation states and route guards.

	E2E tests
	Teacher activation, resource reuse, pre-live/start/end session, student join/follow, reconnect recovery, assignment submission.

	Visual regression
	Core shells and high-value routes at representative desktop/tablet/mobile sizes; component states in Storybook or equivalent.

	Accessibility tests
	Automated checks plus manual keyboard, focus, zoom, screen-reader spot checks and reduced-motion verification.

	Network tests
	Slow 3G/4G simulations, offline, request timeout, retry, provider disconnect and interrupted upload.


22.1 Mandatory usability tasks before broad release
A teacher must be able to create the first class in under two minutes without institution setup, upload a PDF and reuse it in a second class without uploading again, start a live class without copying a meeting link, and teach through a sequence of PDF page 14 → annotation → image → whiteboard → return to PDF without losing position. A student must be able to join once by code/link, later enter a live class without setup friction, and still understand the teacher’s current page when bandwidth degrades. A teacher ending the class must be able to publish selected resources while keeping private material private.
23. Frontend delivery, environments and CI/CD
Every pull request that changes user-facing frontend behavior should produce a reviewable preview environment. Product, design and QA should be able to open the exact browser implementation without checking out a branch locally. The preview should use safe development data and must never connect to production user data by default.
	Environment
	Purpose

	Local
	Developer workflow using mocks or development APIs; supports deterministic component states.

	PR preview
	Per-branch review for product/design/QA; feature flags and seeded data available.

	Staging
	Integrated backend services, realistic permissions, provider sandbox and release-candidate testing.

	Production
	Versioned release with monitoring, analytics, error reporting and rollback capability.


	Requirement ID
	Requirement

	FE-CICD-001
	CI must run type checks, production build, unit/component tests and lint/format checks before merge.

	FE-CICD-002
	Critical E2E smoke tests run on staging or a stable preview before release.

	FE-CICD-003
	Visual changes to shared components require design-system review and regression screenshots for affected states.

	FE-CICD-004
	Production bundles must generate source maps for error monitoring using secure upload/hosting practices appropriate to the chosen platform.

	FE-CICD-005
	Feature flags or release toggles must allow unfinished routes to remain deployed but inaccessible to users.

	FE-CICD-006
	Rollback must be possible without a database rollback when the change is frontend-only.


24. Release plan, milestones and quality gates
The frontend should be delivered in coherent vertical slices rather than building forty-five static pages first. Each milestone must include real navigation, representative states and integration seams. This prevents the team from scaling an unproven visual or interaction model across the whole product.
	Milestone
	Frontend scope
	Exit condition

	M0 — Foundations
	Tokens, typography, navigation shells, routing, API client pattern, query/state baseline, accessibility utilities, preview deployment.
	Design-system primitives and shell pass desktop/mobile review; CI and preview environment operational.

	M1 — Teacher core
	Teacher Home, Classes, Create/Edit, Class Overview, basic Students/Announcements.
	Teacher can create/open class and reach a coherent next-class workflow with loading/error/empty states.

	M2 — Resources
	Library, class resources, detail, upload/processing, share, permissions, bookmarks/search.
	Upload once/reuse twice journey works end-to-end against real or contract-faithful APIs.

	M3 — Live teaching
	Preflight, Teaching Desk, stage, annotation, whiteboard, participants/Q&A, reconnect, end summary.
	Critical teaching continuity usability task passes and low-bandwidth recovery is demonstrable.

	M4 — Student
	Student home/classes/resources/assignments/live/offline.
	Student mobile journey passes accessibility and weak-network testing.

	M5 — Shared & ops
	Notifications, search, settings, localization, help, support/incident/audit surfaces.
	Role-aware route coverage complete; support data access and audit context verified.

	M6 — Hardening
	Performance, a11y, analytics, visual regression, security review, browser/device matrix.
	Release gates satisfied; no P0/P1 frontend defects; product acceptance complete.


24.1 Quality gates
Every feature review answers the same questions: What user job is being solved? Is entry → action → success → failure → recovery complete? Is one primary action unmistakable? Did the design add structure the user does not need? Can teaching continue if a provider, resource or network fails? Are existing components and tokens reused? What intentionally changes by teacher desktop, tablet and student mobile? Is accessibility built in? Could private teacher resources or student data leak? Is the experience designed for slow networks? Which events prove success or reveal friction?
25. Definition of done and product acceptance
A frontend feature is done only when it is product-complete, not when the happy-path screen renders. The feature must be connected to the correct route and shell, use the design system, handle realistic content lengths, pass role/permission checks, include responsive behavior, expose required loading/empty/error/offline states, support keyboard/focus behavior, emit required analytics, and pass its automated and manual QA criteria.
	Acceptance area
	Required evidence

	Functional
	Primary and secondary actions work against the agreed API or a contract-faithful adapter; navigation/return context is correct.

	States
	Loading, empty, no-results, validation, error, permission, offline/reconnecting and success states exist where applicable.

	Responsive
	Desktop/tablet/mobile behavior matches role-specific requirements; no unintended horizontal scroll; 200% zoom usable.

	Accessibility
	Keyboard/focus, contrast, labels/names, reduced motion, semantic structure and target sizes verified.

	Performance
	No unnecessary large dependency in the initial bundle; previews/media load on demand; target performance checked.

	Security/privacy
	Role/permission aware; no private-resource leakage; destructive and capture/share actions explicit.

	Instrumentation
	Journey success/failure events implemented and documented; analytics failure never blocks product action.

	QA
	Unit/integration coverage appropriate; critical journey E2E updated; visual regression reviewed when UI changes.

	Documentation
	Component/API behavior and any new token/state documented; product/design decisions updated when they change the system.


	Release standard  Do not ship a visually complete screen that lacks failure, offline/reconnecting, permission, responsive or accessibility behavior where those states are possible.


Appendix A. Complete route inventory
	#
	Domain
	Page / major state
	Primary action

	1
	Auth
	Sign in
	Authenticate / continue

	2
	Auth
	Create account
	Create account

	3
	Auth
	Join class
	Join with code/link

	4
	Auth
	Provider connection
	Connect provider

	5
	Teacher
	Teacher Home
	Start next class

	6
	Teacher
	Classes
	Create class / Open class

	7
	Teacher
	Create / Edit Class
	Create class

	8
	Teacher
	Class Overview
	Start class

	9
	Teacher
	Class Resources
	Present / Add resource

	10
	Teacher
	Class Students
	Invite students

	11
	Teacher
	Class Assignments
	Create assignment

	12
	Teacher
	Class Sessions
	Open session record

	13
	Teacher
	Announcements
	Post announcement

	14
	Live classroom
	Pre-live Check
	Start live class

	15
	Live classroom
	Live Teaching Desk
	Present / Continue teaching

	16
	Live classroom
	Presenter Stage
	Navigate / present resource

	17
	Live classroom
	Annotation Mode
	Annotate

	18
	Live classroom
	Whiteboard
	Draw / return

	19
	Live classroom
	Participants & Q&A
	Respond / manage hand

	20
	Live classroom
	Screen Share / External Mode
	Share selected source

	21
	Live classroom
	Reconnecting / Degraded Network
	Reconnect / continue

	22
	Live classroom
	End Session Summary
	Finish and publish selected items

	23
	Resources
	Teacher Library
	Open / Present / Upload

	24
	Resources
	Resource Detail
	Present / Share

	25
	Resources
	Upload & Processing
	Upload

	26
	Resources
	Share to Multiple Classes
	Share

	27
	Resources
	Resource Permissions
	Save visibility

	28
	Resources
	Resource Search
	Open result

	29
	Resources
	Present-only Student State
	Follow teacher

	30
	Resources
	Bookmarks / Resume Teaching
	Resume at bookmark

	31
	Student
	Student Home
	Join live class

	32
	Student
	Student Classes
	Open class

	33
	Student
	Student Class Overview
	Join / Open latest resource

	34
	Student
	Student Resources
	Open resource

	35
	Student
	Student Assignments
	Open assignment

	36
	Student
	Assignment Submission
	Submit assignment

	37
	Student
	Live Join
	Join class

	38
	Student
	Live Stage
	Follow teacher / Raise hand

	39
	Student
	Downloads / Offline
	Open downloaded material

	40
	Shared/Ops
	Notifications
	Open relevant object

	41
	Shared/Ops
	Global Search
	Open result

	42
	Shared/Ops
	Profile & Account
	Save changes

	43
	Shared/Ops
	Preferences
	Save preferences

	44
	Shared/Ops
	Language & Locale
	Apply language

	45
	Shared/Ops
	Help & Support
	Search help / Contact support

	46
	Shared/Ops
	Account Lookup
	Open support context

	47
	Shared/Ops
	Moderation / Safety
	Resolve / escalate

	48
	Shared/Ops
	Incident Tools
	Update incident

	49
	Shared/Ops
	Audit Log
	Filter / inspect event


Exact URL paths are an engineering routing decision, but paths should be role- and entity-stable. Recommended conventions are /teacher, /teacher/classes/:classId, /teacher/library, /live/:classId or /live/:sessionId, /student, /student/classes/:classId, /settings/* and /ops/*. Deep links must remain valid after reload and must not depend on display names.
Appendix B. Component inventory
	Family
	Components / responsibility

	Foundations
	Semantic colors, typography, spacing, grid, radius, elevation, motion and icons.

	Actions
	Primary/secondary/ghost/danger/icon buttons, menus, split action if later justified.

	Inputs
	Text, textarea, select/combobox, checkbox, radio, toggle, date/time, file upload, class code.

	Navigation
	Global rail, student bottom nav, class local tabs, command search, breadcrumbs when needed.

	Content
	Class item, resource item/tile, assignment item, session item, announcement, roster row, notification.

	Feedback
	Inline alert, banner, toast, skeleton, empty, error, offline/reconnecting, permission and progress.

	Overlays
	Modal, drawer, popover, tooltip, bottom sheet, command palette.

	Teaching
	Live top bar, Today’s Desk, stage, presenter toolbar, annotation toolbar, participant rail, control dock, follow indicator.

	Resource
	PDF/slide/image/video previewers, bookmark, visibility control, processing queue, share picker.

	Student
	Join-live card, due item, submission form, download state, mobile live controls.

	Support
	Dense lookup, incident timeline, moderation evidence panel, audit row/detail.


Appendix C. Frontend API and integration expectations
This appendix is not a backend design. It defines the frontend contract surface needed to implement the PRD without mocking away important states. API naming, transport and service boundaries may vary, but the UI needs equivalent capabilities.
	Capability
	Frontend contract requirement

	Authentication/session
	Current user/role, sign in/out, verification state, session refresh/expiry, role-aware route access.

	Classes
	List/create/update/archive, membership summary, join code/link, schedule, live/current session state.

	Roster
	List/invite/remove/join state; attendance context where available.

	Resources
	Upload initiation, progress/completion, processing status, preview metadata, visibility/download permission, class sharing, bookmark/position, versioning.

	Assignments
	List/create/update, due state, resource refs, submission summary; student draft/submission operations.

	Announcements
	List/create, importance, resource refs.

	Sessions
	Preflight/provider state, start/end, mode, attendance summary, resources used, stage snapshots, publish/sync state.

	Live real-time
	Stage resource/page, annotations, participant presence/hands/questions, connection quality, version/reconnect state.

	Notifications
	List/read/group/deep-link object metadata.

	Search
	Role-aware search across allowed object types with pagination/cursor and permission filtering.

	Settings/locale
	Profile, preferences, language/locale, notification/live defaults.

	Support/ops
	Role-restricted account lookup, moderation case, incident and audit endpoints with explicit authorization.


C.1 Error contract
APIs should return stable error codes such as AUTH_EXPIRED, PERMISSION_DENIED, VALIDATION_ERROR, RESOURCE_PROCESSING_FAILED, UNSUPPORTED_FILE, PROVIDER_DISCONNECTED, NETWORK_TIMEOUT, SESSION_ALREADY_ENDED and RATE_LIMITED, with field-level validation data where appropriate. The frontend maps these codes to localized recovery copy. Raw server exceptions must not be the primary user message.
	Final product test  If the user cannot understand where they are, what matters, what action to take, or how to recover while staying in the classroom context, the frontend should be simplified before another feature is added.


Frontend PRD v1.0   •   Page
