# Kakshya MVP Product Requirements Document

> Teacher-first hybrid classroom · Lean validation release · v1.0

KAKSHYA / MVP PRODUCT REQUIREMENTS DOCUMENT
KAKSHYA
MVP Product Requirements Document
Teacher-first hybrid classroom · Lean validation release · v1.0
 
 
 
 

 MVP promise: A teacher should be able to create a class, bring students in, upload teaching material once, start teaching without handling meeting links, present and annotate that material live, and leave students with the selected resources afterward — without leaving Kakshya.

 Document field
 Value

 Document owner
 Product + Frontend Engineering

 Status
 Lean MVP source of truth for build and pilot validation

 Version
 1.0

 Primary audience
 Product, design, frontend, backend/platform, QA

 Derived from
 Kakshya Frontend PRD v1.0 + Technical Architecture v1.0 + Design System / Component Specification v1.0

 MVP principle
 Teaching continuity first; administration only where it directly enables teaching

 Scope rule
 If a feature does not reduce teacher teaching friction or student participation friction, it is deferred unless required for safety/reliability.

Document contents
1. Executive summary and MVP intent
2. MVP problem, users and product principles
3. MVP success outcomes
4. Critical end-to-end journeys
5. MVP information architecture
6. Teacher experience requirements
7. Resource and presentation requirements
8. Live classroom requirements
9. Student experience requirements
10. Announcements and class communication
11. Localization, accessibility and low-bandwidth behavior
12. Security and privacy
13. Explicit MVP non-goals
14. MVP analytics and validation
15. Release plan and acceptance gates
Appendix A. Lean route inventory
Appendix B. Scope reduction from Frontend PRD v1.0
1. Executive summary and MVP intent
Kakshya is a teacher-first classroom application for lecturers, tutors and private instructors who may teach across college sections, tuition groups, revision batches and small private classes. The MVP treats every class as teacher-owned. Institution, department and subject metadata may be useful, but none is required to create or run a class.
The MVP is deliberately narrower than the existing Frontend PRD v1.0. It is designed to validate one core product loop before expanding into broader learning-management or operational features.
 Core loop: Create class → students join → add/reuse resources → Start Class → present/annotate/switch resources → End Class → selected material remains available.

The differentiator is not file storage and not video calling by itself. It is the combination of a persistent class, one-tap live teaching after initial setup, and a resource-first teaching stage where the teacher can use PDFs, slides and images while teaching without searching local folders, opening Drive, or repeatedly sharing meeting links.
The MVP should be small enough to pilot with real teachers quickly. Features that are useful but not necessary to validate this loop are explicitly deferred.
2. MVP problem, users and product principles
2.1 Problem to solve
A teacher may teach the same subject to multiple college sections and also teach small tuition groups. Today, the live lesson often requires switching among meeting software, local folders, cloud drives, slide viewers, PDFs and messaging tools. Students then receive material and updates through separate channels. Kakshya should remove that context switching.
2.2 Primary users
 User
 MVP context
 Primary job

 Teacher
 College lecturer, tutor, revision/private instructor; primarily laptop/desktop while teaching
 Start and run a class quickly; reach and present reusable teaching material; manage basic class membership and updates.

 Student
 Primarily mobile; may have limited storage/connectivity; email cannot be assumed
 Join a class once; know when it is live; follow the teacher’s material; access resources the teacher chose to share.

2.3 Product principles
 Principle
 MVP consequence

 Teacher-owned, not institution-owned
 A class can represent a college section, tuition batch, revision group or private group. Institution metadata is optional.

 Teaching first
 Administrative UI exists only to support teaching. No ERP-style hierarchy is required.

 Upload once, reuse
 Resources belong to the teacher and can be attached to multiple classes without duplicate upload.

 One-tap live after setup
 Provider/device setup happens on first use or when a problem/change requires it. Normal class start should not require a copied meeting link or repeated preflight.

 Resource-first live room
 Teaching material owns the stage. Video and participant controls remain secondary.

 Student simplicity
 Students should understand live state, class updates and available resources with minimal navigation.

 Low bandwidth by design
 When connectivity degrades, preserve teacher material/stage state before preserving participant video quality.

 Progressive disclosure
 Advanced controls stay hidden until needed; the default path stays short.

3. MVP success outcomes
 Outcome
 MVP target / evidence

 Fast teacher activation
 A new teacher can create a class, add one resource, invite students and reach a ready-to-start class without institutional setup.

 Low live-class friction
 After first-time provider/device setup, teacher starts a class without copying a link or entering a meeting ID.

 Resource reuse
 The same uploaded resource can be used in a second class without another upload.

 Teaching continuity
 Teacher can move PDF/slide/image → annotate → another resource → return, without losing the original position.

 Student clarity
 Student can join a class by code/link, see that it is live, enter it, follow the presented resource, and later open shared material.

 Weak-network resilience
 A short connection loss does not erase class context or the current teaching position.

 Pilot usefulness
 Teachers voluntarily reuse Kakshya for repeated classes rather than returning to a Drive + meeting-link workflow for the same teaching task.

4. Critical end-to-end journeys
4.1 Teacher activation
Create/sign in to teacher account.
Create a class with only a class name required.
Add a resource from local device or existing teacher library.
Invite students using class link/code/QR.
Connect the live provider and verify devices only if not already configured.
Start the first class.
4.2 Reuse a teaching resource
Open Library or class Resources.
Choose an existing resource.
Attach/share it to another class without re-uploading.
Start class and present it directly from Kakshya.
4.3 Run a live class
Open class and press Start Class.
If setup is healthy, transition directly into connecting/live state; show preflight only when first-time setup or an issue requires it.
Open a prepared/recent class resource from Quick Resources / Today’s Desk.
Present PDF, slide or image to students.
Annotate while students see the same presented state.
Switch resource or open the basic blank canvas, then return without losing the previous position.
End the class and choose which resources remain visible to students.
4.4 Student participation
Join the class once using code/link/QR; email is not required.
See LIVE NOW when the class is active.
Tap Join Class.
Follow the teacher’s current resource/page or slide.
Raise hand if enabled.
After class, open only the resources the teacher made class-visible.
5. MVP information architecture
The MVP information architecture is intentionally shallow. It removes modules that are not required for the core teaching loop.
 Area
 MVP navigation

 Teacher global
 Home · Classes · Library · Profile/Language

 Class workspace
 Overview · Resources · Students

 Class Overview
 Live/next state, Start Class, latest announcement, recent/prepared resources, join/invite shortcut

 Live mode
 Live top bar · Quick Resources/Today’s Desk · Presenter Stage · Participant rail · Control dock

 Student global
 Home · Classes

 Student class
 Overview · Resources · Join Live when active

 MVP rule: Assignments, Sessions, Calendar, global Students, global Search, support/admin operations and a dedicated Notifications center do not appear in the primary MVP navigation.

6. Teacher experience requirements
6.1 Teacher Home
Home orients the teacher around the next useful action rather than dashboard metrics. It should show the next/active class, a clear Start/Return action, recent classes and recently used resources. If no schedule is configured, classes remain directly accessible; the product must not invent fake schedule data.
6.2 Create / Edit Class
 Requirement
 MVP rule

 Required field
 Class name only.

 Optional fields
 Subject, institution/college label, simple schedule/next time.

 Deferred during creation
 Provider connection and student invitation unless teacher chooses to continue immediately.

 Class type
 No separate “college”, “tuition” or “revision” modes. All are simply classes.

 Error behavior
 Preserve entered values after recoverable errors.

6.3 Class Overview
The Overview answers: Is the class live? What happens next? What did I last use? What was announced? Who is in the class? It should not duplicate the full Resources or Students pages.
Start Class / Return to Class is the dominant action when relevant.
Show recent or prepared teaching resources with quick Present/Open actions.
Show the latest important announcement and a short Post Announcement action.
Show student count and invite shortcut; no student-information-system fields.
6.4 Students
Teachers can invite students with class link, code and QR, see current membership, remove a member, and search the roster. Attendance records, profiles, guardians, grades and institutional student records are outside the MVP.
7. Resource and presentation requirements
7.1 Teacher Library
The Library is reusable teaching memory, not a folder tree or Drive replacement. Uploading a class resource also makes it available to the teacher library. Teachers can search by name and see recent use. Deep folder hierarchies, version history and document authoring are deferred.
7.2 MVP resource types
 Type
 MVP behavior

 PDF / book PDF
 Preview, page navigation, fit/zoom, present, annotate.

 Slides
 Convert/render to presentation view, slide navigation, present, annotate.

 Image / figure
 Preview, fit/zoom, present, annotate.

 External/unsupported content
 Use screen share as fallback. Native web/video embedding is not a release blocker.

7.3 Resource visibility
 Visibility
 Student behavior

 Teacher-private
 Never visible to students.

 Present-only
 Visible on the synchronized live stage while teacher is presenting; unavailable from class Resources afterward.

 Class-visible
 Available to students from the class after the teacher shares/publishes it.

MVP does not promise DRM. The product controls access according to its permissions, but it must not imply that view-only content can never be captured outside the platform.
7.4 Quick Resources / Today’s Desk
Today’s Desk remains a live-teaching quick-access surface, but it must not become another folder that teachers are required to maintain. The MVP should automatically suggest recently used and class-attached resources, allow optional pinning, and allow search/add during class. A teacher who does no preparation must still be able to press Start Class and teach.
7.5 Resource continuity
Remember the teacher’s last live position for each resource used in a class/session where feasible.
Returning from another resource or blank canvas restores the previous page/slide and zoom/fit state.
MVP does not support in-place resource version replacement. A revised upload may create a new resource, avoiding complex stale bookmark/version behavior.
8. Live classroom requirements
8.1 Start Class
Start Class is the central interaction. Provider-specific URLs, meeting IDs and passwords must not be the normal user experience. The underlying media provider remains abstracted behind Kakshya.
 State
 Expected behavior

 First live class / new device
 Run provider connection and mic/camera permission check.

 Normal repeat use
 Start Class → connecting → live. No repeated full preflight screen.

 Permission/provider problem
 Remain in class context and show the exact blocker with retry/recovery.

 Weak connection detected
 Explain degraded mode and prioritize teaching stage/audio over participant video.

8.2 Live layout
 Region
 MVP responsibility

 Live top bar
 Class title, live/connection state, attendee count, End Class.

 Quick Resources / Today’s Desk
 Small collapsible set of recent/pinned/class resources + Add/Search.

 Presenter Stage
 Largest region; PDF/slide/image/basic blank canvas/screen share.

 Presenter tools
 Page/slide, fit/zoom, pointer, annotation entry.

 Participant rail
 Compact participants/presence and optional raised hands; collapsible.

 Control dock
 Mic, camera, present/resources, blank canvas, screen share, End/More as needed.

8.3 Presentation synchronization
The teacher is authoritative for the presented resource and current page/slide. In the MVP, students in live class follow the teacher’s current stage. Independent live browsing and “return to teacher” mode are deferred; this materially reduces synchronization complexity while preserving the central teaching experience.
8.4 Annotation
Annotation is part of the MVP because it directly replaces the teacher’s physical-board behavior over slides, books and figures. The MVP toolset is intentionally small: Pen, Highlighter, Arrow, Eraser and Undo/Redo. Annotations do not modify the source file.
8.5 Basic blank canvas
If the annotation implementation supports it without creating a separate subsystem, the MVP includes a simple blank canvas using the same drawing tools. It does not require multipage whiteboards, shapes, saved snapshots, templates or long-term whiteboard documents. Switching back must restore the previous resource position.
8.6 Screen share fallback
Screen share is available for software demos, websites or unsupported content. The teacher must always see a clear sharing indicator and Stop Share action. Stopping share returns to the prior Kakshya stage state.
8.7 End Class
Ending a class returns the teacher to the class context. The teacher can confirm which presented resources are class-visible. The MVP may show a compact session completion message, but detailed attendance analytics, resource-usage reports, teacher notes and publish workflows are not release requirements.
9. Student experience requirements
Students are mobile-first. The student experience is intentionally smaller than the teacher experience and should not expose provider setup, teacher-private resources, sharing permissions or resource-library concepts.
9.1 Join and identity
Join by class code, link or QR.
Student joining cannot require a personal email address.
Exact credential/session model is a backend decision, but repeat entry should not require rejoining the class every time.
9.2 Student Home / Classes
If any class is live, LIVE NOW appears first with Join Class.
Otherwise show classes and recent/important announcements or resources.
No assignment/task navigation in MVP.
9.3 Student Live
Shared teaching material fills most of the screen.
Teacher video is secondary/small and may degrade before teaching material synchronization.
Student sees the same teacher-controlled page/slide and live annotations.
Raise Hand may be included as the only student live interaction beyond mic/camera controls, if the provider/architecture supports it cleanly.
9.4 Student Resources
Students see only class-visible resources. Present-only resources disappear from normal class resources after the live session. The MVP may rely on normal browser/device download behavior for shared files; a full offline/PWA download manager is deferred.
10. Announcements and class communication
Announcements remain class-scoped and intentionally lightweight. The goal is to replace scattered notice messages, not to create a social chat product.
Teacher can post a short announcement and optionally attach a class-visible resource.
Student sees latest/important announcements on class/home surfaces.
Threaded chat, reactions, direct messaging and scheduled announcements are deferred.
In-app live/announcement state is required. External push/SMS/email delivery may be added later and is not a release blocker for the browser MVP.
11. Localization, accessibility and low-bandwidth behavior
11.1 English and Nepali
English and Nepali remain first-class interface languages from the start. All user-facing strings must be localizable, layouts must tolerate longer Nepali text, and Devanagari must be tested for clipping in navigation, buttons, forms and live controls. BS date display is not an MVP requirement unless separate validation makes it necessary.
11.2 Accessibility
Core actions must be keyboard accessible on teacher desktop and have clear labels/focus states. Student mobile controls require adequate touch targets. Color cannot be the only indicator for live, error, disabled or connection states. Reduced-motion behavior applies to live room transitions and panels.
11.3 Low bandwidth
 Situation
 MVP behavior

 Resource loading
 Show progress/processing and retain class context; do not block the entire class page.

 Short network loss during live
 Keep last known teaching stage visible and attempt reconnect.

 Degraded live connection
 Reduce participant video first; preserve stage synchronization and teacher audio where possible.

 Previously loaded student resource
 Browser/cache behavior may help, but a formal offline download manager is deferred.

12. Security and privacy
Backend authorization is authoritative; hiding a button is never sufficient access control.
Teacher-private resources must not appear in student queries, previews, caches or links.
Present-only resources may be rendered to students during live teaching but are not exposed as normal post-class resources.
Meeting/provider credentials and sensitive tokens must not be exposed as user-facing meeting URLs or stored insecurely in long-lived browser storage.
Mic/camera state is always visible to the user; Kakshya must not silently enable capture.
Class membership and student data collected in MVP should remain minimal.
13. Explicit MVP non-goals
The following features are intentionally deferred even where they appear in the broader Frontend PRD v1.0. Deferring them is a product decision, not an omission.
 Deferred area
 Reason

 Assignments, submissions, grading
 Useful LMS functionality, but not required to validate the core live-resource teaching loop.

 Detailed attendance and session history
 Adds data/management complexity before teaching flow is proven. Basic live presence may exist internally.

 Full whiteboard system
 Multipage persistence, snapshots, shapes and durable collaborative boards are deferred.

 Independent student browsing during live
 Teacher-follow mode is sufficient for MVP and simplifies realtime synchronization.

 Advanced Q&A/chat
 Raise hand only if simple; no chat/social feed.

 Global Calendar / recurring scheduling engine
 Class schedule can be optional and lightweight.

 Global Search / command palette
 Class and library search are sufficient initially.

 PWA offline download manager
 Graceful degradation first; formal offline resource lifecycle later.

 Resource version history / replacement
 Revised uploads may be new resources in MVP.

 Bookmarks and advanced teaching memory
 Automatic last-position memory is enough to validate continuity.

 Notification center + SMS/email/push integrations
 In-app state first; external delivery later.

 Support/admin/moderation/incident UI
 Operational needs handled separately during pilot; not normal user navigation.

 Parent portal, payments, fees, ERP, HR, payroll, transport, admissions
 Outside Kakshya MVP product category.

 AI features
 No AI requirement for MVP.

 Native video infrastructure
 Use a managed provider; Kakshya owns the classroom experience and provider abstraction, not the media network itself.

14. MVP analytics and validation
Instrumentation exists to validate the teaching loop, not to build an analytics product. Analytics failure must never block class actions.
 Event / measure
 Why it matters

 class_created
 Teacher activation.

 student_joined_class
 Joining friction.

 resource_uploaded
 Resource adoption.

 resource_reused_in_second_class
 Validates upload-once/reuse value.

 session_start_requested / session_started
 Start-class friction and provider reliability.

 resource_presented / resource_switched
 Whether the live-resource workflow is actually used.

 annotation_used
 Whether teachers use Kakshya as a teaching surface rather than just file storage.

 live_reconnect_success
 Weak-network resilience.

 student_live_joined
 Student entry success.

 teacher_weekly_repeat_use
 Most important pilot signal: the teacher comes back for subsequent classes.

15. Release plan and acceptance gates
Build the MVP as vertical slices. Do not build every screen statically before integrating the core classroom loop.
 Milestone
 Scope
 Exit condition

 M0 — Foundation
 Auth shell, roles, localization foundation, class routing, API/query pattern, base design tokens/components.
 Teacher/student shells work on target desktop/mobile; core error/loading states exist.

 M1 — Class + Resources
 Teacher Home, Classes, create/edit, class Overview/Resources/Students, Library, upload/processing, share/reuse, announcements.
 Teacher creates class, student joins, PDF/image/slide becomes reusable resource in two classes.

 M2 — Live Teaching
 Provider connection, one-tap repeat Start Class, stage, resource sync, annotation, basic blank canvas if feasible, screen share, reconnect.
 Teacher can teach PDF → annotate → image/slide → return without losing position; student follows stage.

 M3 — Student + Pilot Hardening
 Student mobile home/class/resources/live, Nepali QA, weak-network handling, privacy/security, performance and pilot instrumentation.
 Critical teacher and student journeys pass on representative laptop + mid-tier mobile under normal and degraded network conditions.

15.1 MVP release acceptance tasks
A teacher creates the first class in under two minutes without institution setup.
A teacher uploads a PDF and uses that exact resource in a second class without re-uploading.
After first-time live setup, a teacher starts a repeat class without copying a meeting link or completing an unnecessary full preflight.
During live class, a teacher presents a PDF page, annotates it, switches to a slide/image or blank canvas, and returns to the original page without losing position.
A student joins a class without email, later sees LIVE NOW, enters the live class and follows the teacher’s current resource/page.
A present-only resource can be shown live but is not exposed to the student as a normal post-class resource.
A short network interruption preserves class identity and last teaching stage while reconnecting.
Core teacher flows work in English and Nepali without clipped controls or broken layouts.
Appendix A. Lean route inventory
 #
 Domain
 Page / state
 Primary action

 1
 Auth
 Sign in / create account
 Continue

 2
 Auth
 Join class
 Join by code/link/QR

 3
 Auth
 Provider connection (first use / recovery)
 Connect / retry

 4
 Teacher
 Home
 Start / open class

 5
 Teacher
 Classes
 Create / open class

 6
 Teacher
 Create / Edit Class
 Create / save

 7
 Teacher
 Class Overview
 Start / return to class

 8
 Teacher
 Class Resources
 Present / add resource

 9
 Teacher
 Class Students
 Invite / manage membership

 10
 Teacher
 Library
 Open / upload / attach to class

 11
 Live
 Connecting / recovery
 Start / retry

 12
 Live
 Teaching Room
 Present / continue teaching

 13
 Student
 Home / Classes
 Open / join live

 14
 Student
 Class Overview
 Join live / open update

 15
 Student
 Class Resources
 Open resource

 16
 Student
 Live Stage
 Follow teacher / raise hand if enabled

 17
 Shared
 Profile / Language
 Save

Appendix B. Scope reduction from Frontend PRD v1.0
The broader Frontend PRD remains useful as a future-state reference. For the MVP, the following interpretation governs whenever the documents differ.
 Broader PRD area
 MVP treatment

 Class tabs: Overview, Resources, Students, Assignments, Sessions
 Keep Overview, Resources and Students only. Announcements live in Overview.

 Full pre-live Check every session
 First-use/change/problem flow; normal repeat Start Class should be direct.

 Today’s Desk as prepared collection
 Keep as auto-suggested/pinnable quick resources; preparation is optional.

 Presenter supports student independent browsing
 MVP students follow teacher only.

 Annotation: pen/highlighter/arrow/text/eraser
 MVP: pen/highlighter/arrow/eraser/undo-redo; text tool may follow.

 Full whiteboard with pages/snapshots
 MVP: basic blank canvas only if it can reuse annotation infrastructure.

 Detailed End Session Summary
 MVP: simple end state + share/publish selected resources.

 Bookmarks/resource version history
 MVP: automatic last position; revised files may be new resources.

 Assignments/submissions
 Deferred.

 Offline downloads / PWA
 Deferred; retain graceful degradation.

 Global search, Calendar, Notifications center
 Deferred.

 Support/moderation/incident/audit routes
 Removed from normal MVP product; handled operationally during pilot.

 Full analytics/observability surface
 Keep only the instrumentation required to measure core journeys and debug live failures.

 MVP product test: If Kakshya cannot make “open class → Start Class → teach with my material” substantially easier than the teacher’s current combination of meeting app + local files/cloud drive, nothing else in the roadmap matters yet.

Kakshya MVP PRD v1.0  •  Page
