# Kakshya usability audit — 2026-10-23

Status: **source and component-level audit** (not a moderated user study and not yet a complete visual/phone QA pass).
Goal: reduce visible cognitive load and dead-end navigation; **do not redesign the public homepage, replace Class Memory, or introduce extra teaching requirements**.

## Priority observations

| Flow / page | Observable source/UI evidence | First action | Risk |
| --- | --- | --- | --- |
| Live teaching desk (`LiveTeachingPage`) | 41 button instances, toolbar covers writing modes, palette, zoom, page switching, history, whiteboard, materials and presentation focus; at least 51 state hooks | Real-device UX test; group rarely used tools without obstructing essential pen/page actions; confirm stylus/projector/mobile behavior | High — don't change without browser and stylus checks |
| Prepare lesson (`LivePreflightPage`) | Resource selection plus a second long list repeating every selected resource for reorder | **In PR #220:** collapse optional `Teaching material order` until requested; preserve move-up/down | Low |
| Class students (`ClassStudentsPage`) | Expanded class-code/link invitation panel before roster; empty join-request panel even when none pending | **In PR #220:** roster-first, fold invitations, show requests only when pending | Low |
| Home workspace (`WorkspaceHome`) | Large greeting competes with immediately actionable next-class card | **In PR #220:** trim internal hero height without changing cards or public homepage | Low |
| My Library + Class Resources | Two separate resource surfaces; sharing visibility, attachments, and uploading are related but not always explained together | Audit first-time teacher import/share journey; improve labels and cross-links before reorganizing controls | Medium; do not change permission defaults silently |
| Class overview (`ClassOverviewPage`) | Teaching actions, past lessons, announcements, shared resources and access panel on one page | Prioritize next action; reduce duplicated cross-links in a small, reversible change | Medium |
| Teacher saved Class Memory (`ClassMemoryPage`) | Owner pilot screenshot of a one-moment PDF lesson showed a large header, reuse links and bookmark editor above the saved page itself | **In PR #220:** show the real saved content directly after a compact header; put reuse and bookmark controls below in named disclosures; avoid redundant single-moment jump | Low |
| Join class (`JoinClassPage`) | Multi-stage code lookup, confirmation, request/wait and denied membership states | Walk through first-time student and recovery paths on mobile; keep approval status explicit | Medium |
| Shared student materials (`SharedMaterialsPage`) | Search, resource-type filters and class tabs before material grouping | Validate 1, 5, and 20+ class cases; simplify only if actual navigation breaks down | Medium |
| Institution management (`InstitutionPage`) | Recently moved to Overview/People/Classes and contextual dialogs | Run real owner/coordinator onboarding on phone; avoid more rearrangements until feedback | Low, pending feedback |
| Student Class Notebook + reader | Compact date/search lesson cards; reader already has collapsible navigation and optional controls | Preserve; verify accessibility and dense lecture histories | Low |
| Student class overview / class list | Class actions, materials and next saved lesson have clear separate paths | Preserve; verify no redundant links on narrow screens | Low |
| Settings, accounts, platform admin | Account/security and platform-admin workflows are specialized | Sample keyboard and error/recovery paths; don't over-optimize administrative screens ahead of teachers | Lower |

## Navigation consistency rules
1. Show one primary action per task, not every possible form on every page.
2. Put advanced/rare actions in a clearly named, keyboard-accessible disclosure/dialog; never bury the only path to a critical task.
3. Keep `WorkspaceShell`, existing routes and existing study/teaching engines; no parallel UI system.
4. Display error/loading/empty states honestly; do not replace access problems with empty-list messages.
5. Maintain student and institution ownership/permissions; this is a frontend usability pass only.
6. Before merging, test desktop + narrow phone, keyboard navigation, class codes and student invites, material reordering, in-class tools and the Class Memory reader.

## PR #220 acceptance
- Teaching preparation initially presents material choice and start action; moving the teaching order remains possible after a single explicit click.
- Class roster is immediately scannable; Invite/Add is always visible as a named disclosure; pending requests are shown when present.
- Internal Home greeting is shorter; all existing next actions still navigate correctly.
- Teacher saved Class Memory shows the actual PDF/whiteboard before reuse/bookmark actions; existing author-only bookmarks and cross-class reuse remain accessible and browser tests open them explicitly.
- No backend schema, data, Class Memory, institution membership, student browsing, or public homepage changes.

## Follow-up sequence
1. Complete browser and local testing of PR #220.
2. Real classroom/stylus UI review of live teaching desk, then a **separate** small PR if justified.
3. Observe materials import → attach → teaching → student visibility with a first-time teacher.
4. Revisit Class Overview and onboarding/navigation only where task walkthroughs show concrete confusion.
