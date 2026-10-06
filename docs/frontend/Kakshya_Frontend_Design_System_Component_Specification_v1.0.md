# Kakshya Frontend Design System / Component Specification v1.0

> Repository-native text edition of the approved frontend specification. The source document was authored as a DOCX; this Markdown edition is committed for version control, review, and implementation reference.

<PARSED TEXT FOR PAGE: 1 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 1
KAKSHYA
Frontend Design System / 
Component Specification
Visual language, interaction model and production component contract · v1.0
Specification intent This specification makes the interface reproducible. It defines not only colors 
and buttons, but the spacing, hierarchy, component states, responsive behavior, content constraints 
and domain-specific teaching components required to turn the PRD into a consistent production 
product.
Document field Value
Document owner Product Design + Frontend Design Systems
Primary audience Product designers, frontend engineers, design-system 
engineers, QA, accessibility and product teams
Status Production component and visual-system specification
Product source Kakshya Frontend PRD v1.0; functional principles from 
Teacher-First Classroom guidelines; approved clean/vibrant 
SaaS direction
Primary environments Management/preparation workspace, class workspace, live 
focus mode, student mobile experience
Design-system goal One coherent system that feels mature and spacious rather 
than cramped, childish, dashboard-heavy or generically AI￾generated
Scope boundary Tokens, layout, components, states, motion, content 
behavior, accessibility, responsive rules, Figma/Storybook 
contract and visual QA.
<PARSED TEXT FOR PAGE: 2 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 2
Document contents
1. Design-system mandate and product character
2. Design principles and anti-patterns
3. Token architecture and governance
4. Color system
5. Typography and multilingual type
6. Layout, grid, spacing and density
7. Borders, radius, elevation and surfaces
8. Iconography, imagery and resource previews
9. Motion and transition language
10. Responsive strategy and device behavior
11. Accessibility foundation
12. Navigation components
13. Buttons and actions
14. Form controls and inputs
15. Feedback, status and system messaging
16. Overlays and transient UI
17. Core content primitives
18. Class and schedule components
19. Resource components
20. Student, assignment and session components
21. Teacher Home composition pattern
22. Class workspace pattern
23. Live classroom component system
24. Presenter, annotation and whiteboard components
25. Student live and mobile components
26. Settings and support components
27. Component states and behavior matrix
28. UX writing and content rules
29. English/Nepali localization behavior
30. Figma architecture and variables
31. Storybook and code mapping
32. Design QA and visual regression
Appendix A. Token reference
Appendix B. Component inventory
Appendix C. Responsive collapse matrix
Appendix D. Component acceptance checklist
<PARSED TEXT FOR PAGE: 3 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 3
1. Design-system mandate and product character
Kakshya should look and behave like a mature teaching SaaS product, not a template dashboard. The 
interface is professional enough for college lecturers, direct enough for private tutors, and simple enough 
for students who may use inexpensive phones. Its visual identity comes from disciplined hierarchy, space, 
teaching-oriented content previews and confident semantic color—not from decorative school imagery, 
gimmicks or excessive card styling.
The management/preparation experience uses a clean neutral canvas with high-quality white working 
surfaces. Blue carries navigation and information, green carries readiness/start/success, red carries live 
urgency/destructive/error, and amber carries attention or time-sensitive warning. These colors are vivid 
enough to create energy but remain semantic. The live classroom becomes a separate focus environment 
with dark supporting chrome and a bright stage.
Design-system purpose A designer and an engineer should be able to create the same screen 
independently from this specification and arrive at materially the same hierarchy, density, component
states and responsive behavior.
2. Design principles and anti-patterns
Kakshya’s design decisions begin with the teaching job. A page should not be designed by asking which 
cards can fill the available space. It should begin with the next decision the teacher or student must make, 
then expose only the information required to make that decision confidently. Secondary information can 
remain visually quiet or appear on demand.
Principle What it means in practice Failure mode to avoid
Teaching first Next class, current material and live 
action dominate teacher context.
Homepages filled with counts, vanity 
metrics and equal-weight cards.
Spacious, not sparse Use meaningful grouping, stable 
column widths and 20–32px section 
rhythm.
Large empty panels where content 
floats without relationship.
Vibrant, not childish Use saturated semantic accents against 
controlled neutrals.
Rainbow class cards, cartoon icon 
blocks and random file-type colors.
Strong hierarchy One dominant action and one 
dominant content region per 
workflow.
Five colored CTAs competing in a 
header.
Content is visual Resource previews and teaching 
context carry real information.
Generic file icons standing in for 
PDFs/slides/images everywhere.
States are designed Loading, processing, offline, 
permission, reconnect and failure are 
component variants.
Generic spinners/toasts pasted onto 
otherwise static screens.
<PARSED TEXT FOR PAGE: 4 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 4
Principle What it means in practice Failure mode to avoid
Live is focused The stage owns attention; video and 
administration become secondary.
A Zoom clone where webcams 
dominate teaching material.
Student is simpler Remove teacher-only complexity and 
optimize mobile paths.
Shrinking desktop teacher layouts into 
mobile.
2.1 Explicit visual anti-patterns
The system explicitly rejects repeated patterns that made earlier explorations look generic or immature. 
Avoid giant greeting headlines such as “Good morning” as a default dashboard motif; excessive pale-gray 
card grids; rounded rectangles around every piece of text; gradients and glassmorphism in core product 
UI; decorative plants/classroom illustrations inside working pages; random colored squares behind every 
icon; overly bold type at every level; and compressed navigation that forces truncation of ordinary labels.
3. Token architecture and governance
Design tokens are the interface between Figma and code. Feature designers and engineers consume 
semantic tokens such as `color.action.primary`, not raw hex values. Palette tokens may change as branding
evolves without requiring components to reinterpret meaning. Tokens are organized into primitive 
values, semantic aliases and component-specific aliases only when a component has a truly distinct 
contract.
Layer Example Use
Primitive blue.600 = #155EEF Raw palette and scale values. Do not 
use directly in feature screens except 
while defining semantics.
Semantic color.action.primary = blue.600 Meaning shared across components.
Component alias button.primary.bg = 
color.action.primary
Optional mapping when a component 
needs state-specific references.
Mode override live.surface.chrome = #101828 Environment-specific semantic value; 
component APIs stay the same.
Token changes require visual regression review because a semantic token can affect many components. 
Feature code must not introduce one-off hex colors, arbitrary box shadows or irregular spacing values 
merely to match a local mockup. If a new visual value is repeatedly required, it belongs in the system.
4. Color system
The management palette is intentionally clean and high-contrast. Neutral surfaces carry most of the 
interface so semantic colors remain meaningful. Blue is the brand/navigation accent; green is reserved for 
positive action and readiness; red for urgent, live/destructive/error; amber for attention/warning; purple 
may support rare secondary categorization but is not a default class color.
<PARSED TEXT FOR PAGE: 5 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 5
Token Sample Value Role Do not use for
color.bg.canvas #F4F7FB Default authenticated 
application 
background.
Primary buttons, 
status, decorative fill.
color.bg.surface #FFFFFF Working surfaces, 
panels, inputs, modals.
Large page 
background when 
hierarchy requires 
canvas separation.
color.bg.subtle #F8FAFD Subtle grouped area, 
selected/hovered 
neutral zone.
Permanent emphasis 
for primary actions.
color.text.primary #0D1730 Main headings/body 
emphasis.
Disabled metadata.
color.text.secondary #667085 Supporting copy and 
metadata.
Primary call-to-action 
labels.
color.border.default #DDE4EE Default lines and 
panel borders.
Focus indication.
color.brand.primary #155EEF Active navigation, 
links, informational 
emphasis.
Success/start state.
color.status.success #12B76A Start class, ready, 
saved, 
connected/success.
Ordinary 
informational links.
color.status.danger #F04438 Error, destructive, live
urgency/end session.
General decoration.
color.status.attention #F59E0B Due soon, attention, 
warning.
Neutral metadata.
color.status.secondary #7A5AF8 Rare secondary 
state/categorical 
distinction.
Default class theming.
color.live.chrome #101828 Live-session 
frame/chrome.
Management pages.
4.1 Color application rules
 A page should usually expose only one strong green primary action at a time. Start Class is a canonical 
example.
 Blue navigation selection should be confident but not fill large portions of the page. Use pale blue 
surfaces plus blue text/icon, or a modest blue indicator.
 Red is scarce. When red appears, the user should understand that something is live, destructive, failed 
or urgent.
 Resource type can use a small semantic icon accent, but resource preview/content should carry the 
identity. Do not turn file types into a rainbow taxonomy.
<PARSED TEXT FOR PAGE: 6 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 6
 Charts, if introduced later, use an accessible analytical palette separate from the core action palette so 
status colors do not become ambiguous.
 All status colors have text/icon equivalents and meet contrast requirements for the element on which 
they are used.
5. Typography and multilingual type
Typography should feel modern and professional, not heavy. Manrope is the deterministic Latin interface 
family across marketing, authentication and the authenticated product. Nepali uses bundled Noto Sans 
Devanagari. IBM Plex Mono is reserved for genuinely technical values such as class codes, temporary 
credentials or code-like identifiers; it is not a personality font for ordinary headings or controls. A serif is 
not required for the authenticated product; if editorial serif is used in marketing or long learning content, 
it remains outside dense UI controls.
Token Desktop size / line Weight Use
type.display 40 / 48 600 Rare marketing/onboarding 
or major empty states; not 
teacher dashboard 
greetings.
type.pageTitle 30–32 / 38 600 Main route title such as 
Today, Library or Class 
name where not already in 
context header.
type.sectionTitle 20–22 / 28 600 Major workflow sections.
type.panelTitle 16–18 / 24 600 Panels such as Prepared 
resources or Needs 
attention.
type.bodyLg 16 / 24 400–500 Instructional explanation or 
high-value descriptive copy.
type.body 14 / 20 400 Default interface content.
type.label 13 / 18 500–600 Buttons, input labels, tabs 
and compact row names.
type.small 12 / 16 400–500 Metadata, secondary 
timestamps.
type.micro 11–12 / 16 500–600 Rare live/status badges only; 
default application metadata 
stays at 12px or above.
Type hierarchy is created by a combination of size, weight and color. Do not use `font-bold` everywhere. 
Class titles and page titles may use 600; ordinary row labels typically use 500–600; metadata uses regular 
weight. Tabular numerals are used for time, duration and counts when alignment matters.
<PARSED TEXT FOR PAGE: 7 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 7
5.1 Devanagari behavior
Controls must tolerate taller Devanagari glyphs without clipping. Avoid fixed 32px controls for normal 
text. Test Nepali translations for wrap and width rather than assuming English character counts. Letter￾spacing intended for Latin uppercase eyebrows should not be mechanically applied to Devanagari labels.
6. Layout, grid, spacing and density
The product should feel spacious without wasting the screen. Large teacher desktops use generous page 
margins, a stable navigation rail and intentional two-column layouts only where the supporting column 
has a real job. Empty space belongs between groups, not inside oversized cards with too little content.
Viewport Grid / margins Behavior
≥1440px 12 columns; 48–64px outer content 
margin; 24px gutters.
Teacher desktop can use primary + 
supporting column; resource previews 
remain legible.
1280–1439px 12 columns; 32–48px margins; 20–24px
gutters.
Teacher desktop; secondary column 
narrows within defined minimums.
1024–1279px 12 columns; 24–32px margins; 20px 
gutters.
Sidebar may collapse; supporting 
column may stack if content becomes 
cramped.
768–1023px 8 columns; 20–24px margins; 16px 
gutters.
Tablet; class/local nav scrolls; teacher 
management becomes one primary 
column.
<768px 4 columns; 16–20px margins; 12–16px 
gutters.
Student/mobile-first patterns; teacher 
actions simplified.
Implementation container tier Max width Typical use
container.reading 900px Notifications, summaries, focused forms.
container.standard 1180px Classes, learning materials, onboarding.
container.wide 1360px Class management and operational workspaces.
container.workspace 1500px Home, Library and broad teacher preparation surfaces.
All tiers share responsive side gutters: 16px mobile, 20px small screens, 24px desktop and 28px wide desktop.
Feature pages should choose one tier rather than inventing a one-off max width.

Spacing token Value Typical use
space.1 4px Icon/text micro-gap, compact internal 
alignment.
space.2 8px Related controls, compact list rhythm.
space.3 12px Standard inline gap, row internals.
space.4 16px Component padding on compact 
surfaces.
space.5 20px Default panel padding.
space.6 24px Large panel padding and column 
gutter.
space.8 32px Major section separation.
space.10 40px Page-level breathing room.
space.12 48px Large composition break; use 
sparingly.
<PARSED TEXT FOR PAGE: 8 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 8
6.1 Density profiles
Kakshya uses three density profiles. Comfortable is the default for teacher management and settings. 
Compact is allowed for schedules, rosters and support tools where scanning many rows is the job. Focus is 
used in live teaching where stage size is prioritized and controls remain large but peripheral.
Density Row/control rhythm Used by
Comfortable 40–48px controls; 56–80px content 
rows; 20–24px panel padding.
Implementation control tiers are 36px compact, 40px standard and 44px high-value/touch-oriented.
Teacher Home, class overview, library, 
settings.
Compact 36–40px controls; 44–60px rows; 12–
16px cell padding.
Rosters, schedule timelines, 
support/audit, dense selection lists.
Focus/live 44–52px high-value controls; stage gets 
remaining viewport.
Live top bar, dock, presenter tools.
7. Borders, radius, elevation and surfaces
Earlier explorations became childish when every container used large radii and shadows. The production 
system uses moderate radii and relies on spacing and borders first. Panels are not floating bubbles; they 
are structured working surfaces.
Element Radius Elevation / border
Input / standard button 8–10px 1px border where outlined; no default 
shadow.
List row / compact card 10–12px 1px neutral border or borderless inside
parent.
Major panel 12–16px 1px border; subtle shadow only when 
hierarchy benefits.
Modal / drawer 16px Modal shadow; drawer edge shadow 
only.
Status badge 999px pill Pill is allowed because badge is status, 
not a content container.
Live stage 8–12px internal frame Dark chrome; no decorative card 
shadow.
Default shadow for major elevated surface, when used, should be soft and low-opacity, approximately `0 
12px 36px rgba(18,38,63,.06)`. Avoid multiple nested shadows. Hover should usually change 
background/border, not make ordinary cards float.
<PARSED TEXT FOR PAGE: 9 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 9
8. Iconography, imagery and resource previews
Lucide is the default icon family at approximately 1.75–1.9px stroke. Icons communicate action or object 
type; they are not decoration. Unlabeled icon buttons always have accessible names and desktop tooltips. 
Colored icon tiles are reserved for meaningful state/file-type recognition and kept small.
Resource previews are a signature visual element. A PDF row should show an actual page thumbnail 
when available; an image should show the image or meaningful crop; slides should show the slide; 
practice content should show a small structured preview. Generic line placeholders are acceptable only as 
loading/fallback states. This makes the product feel like a teaching workspace rather than a file manager.
Media rule Specification
Aspect ratio Reserve a stable preview ratio by type so lists do not shift 
when thumbnails load.
Fallback Use a neutral document preview pattern with file label; do 
not replace every file with a large colored icon.
Privacy Teacher-private thumbnails never appear in student 
surfaces or analytics screenshots.
Loading Skeleton matches final preview dimensions. Fade in content
without layout movement.
Error Show preview unavailable with open/download/present 
alternatives if permitted.
9. Motion and transition language
Motion explains state change and preserves spatial continuity. It should not make the product feel playful 
during professional teaching. Buttons do not bounce, cards do not float on hover, and live-resource 
switches do not use dramatic transitions.
Interaction Duration Behavior
Hover/focus 80–120ms Color, border, subtle background. No 
scale.
Button press ~80ms Color/opacity; at most 1px translateY if 
used consistently.
Tooltip 120ms in / 80ms out Opacity + max 4px movement.
Tab content 150–180ms Crossfade; preserve scroll where 
expected.
Drawer 200–240ms Translate + fade with standard easing.
Modal 160–200ms Fade + slight rise; no spring.
Resource open/switch 160–220ms Crossfade from stable preview into 
renderer; no blank flash.
<PARSED TEXT FOR PAGE: 10 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 10
Interaction Duration Behavior
Live room entry 280–320ms Stage establishes first; rails/dock settle 
second.
Toast 160–200ms Slide/fade; non-blocking.
Implementation motion tokens:
- motion.instant = 100ms for press/acknowledgement feedback.
- motion.fast = 120ms for hover, focus, border and background changes.
- motion.base = 180ms for state changes and resource/stage transitions.
- motion.slow = 240ms for page/panel arrival, drawers and larger spatial transitions.
- motion.room = 300ms for live-room establishment.

Ordinary working cards do not translate upward on hover; use border/background/elevation changes instead. 
Reduced-motion mode removes spatial translations and reduces transitions to immediate or brief fades. 
Shared application and live-room classes consume the motion tokens so feature pages do not invent timings.
10. Responsive strategy and device behavior
Responsive design changes the workflow, not only dimensions. Teachers primarily use laptop/desktop for 
preparation and live teaching; students are mobile-first. The teacher Home can stack the supporting 
column below the next-class/schedule area on narrower laptops. The student live stage prioritizes shared 
content over participant video and moves Q&A/resources into bottom sheets.
Component Desktop Tablet Mobile/student
Global navigation Expanded 196–216px rail or 
approved compact rail.
Compact/collapsible rail. Student bottom nav; teacher 
uses simplified drawer if 
supported.
Teacher Home Primary + supporting 
column at sufficient width.
Single column or narrower 
support stack; no squeezed 
resource rows.
Teacher mobile is 
secondary; keep 
next-class/start and schedule
first.
Class local tabs Inline under class header. Horizontal scroll. Scrollable tabs or segmented
subset depending route.
Resource library List/grid with previews and 
filters.
List preferred if previews 
become cramped.
Single-column list with 
preview thumbnails.
Live teaching Stage + Today’s Desk + 
optional participant rail.
One rail collapses; stage 
stays dominant.
Student stage-first; teacher 
mobile not primary live￾authoring target.
11. Accessibility foundation
Every production component must ship with keyboard, focus, labeling, contrast and reduced-motion 
behavior as part of the component contract. Accessibility is not a QA patch after page design. WCAG 2.2 AA
is the baseline.
Requirement Design-system rule
Focus ring 2px visible ring with offset; color changes for light/live 
backgrounds. Never remove focus without replacement.
<PARSED TEXT FOR PAGE: 11 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 11
Requirement Design-system rule
Touch target 44×44px minimum on student/mobile; desktop visual icon 
may be 36px inside a 44px hit area.
Contrast Text and interactive controls meet AA; pale semantic fills 
use dark enough text/icon.
Keyboard Menus, tabs, dialogs, comboboxes and live controls follow 
expected keyboard patterns.
Screen reader Icon-only controls have accessible names; dynamic status 
uses appropriate live regions.
Error Error text is programmatically connected to fields; color 
alone is insufficient.
Zoom/reflow Core pages remain usable at 200% zoom; no essential 
information clipped by fixed heights.
12. Navigation components
Navigation should establish place without dominating the workspace. Teacher global navigation contains 
only cross-class destinations; class-specific sections live inside the class workspace. The live room removes
global navigation entirely.
12.1 Global Rail
Property Specification
Expanded width 196–216px preferred on wide teacher desktop. Avoid 140px 
variants that truncate ordinary labels.
Compact width 64–76px only when collapsed intentionally; tooltips 
required.
Item height 40–44px; 8–12px vertical gap by density.
Active state Pale blue/neutral highlight plus brand text/icon; optional 
2px indicator. Avoid giant filled blue pill.
Sections Primary navigation first, utility/notifications separated, 
profile/settings anchored at bottom.
Behavior Collapse preference may persist; route change does not 
reset user preference.
12.2 Top Bar
The teacher top bar is approximately 64–72px and carries compact global search, help/notifications and 
account access. Search should not become the strongest visual object on the page. In live mode, the 
standard top bar is replaced by Live Top Bar.
<PARSED TEXT FOR PAGE: 12 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 12
12.3 Local Tabs
Class workspace tabs use 40–44px height and a clear underline or text/indicator active state. They are not 
separate pill buttons. Tabs scroll horizontally on narrow screens and preserve the current class context in 
the header.
13. Buttons and actions
Button hierarchy encodes decision hierarchy. There is typically one strong primary action per local area. 
In the management UI the primary button uses brand blue for creation/general actions or semantic green 
for a ready/start success action such as Start Class. Red is reserved for destructive/live-end confirmation.
Variant Height Visual Use
Primary / brand 40–44px Blue fill, white label. Create class, Save, Invite, 
Upload when it is the main 
action.
Primary / success 40–44px Green fill, white label. Start class, Complete/Publish
when positive/ready 
semantics are important.
Secondary 40px White/surface with neutral 
border.
View details, Cancel, 
supporting action.
Ghost 36–40px Transparent until hover. Toolbars and low-emphasis 
actions.
Danger 40–44px Red fill only at final 
destructive point.
End class, Delete 
permanently.
Icon 36 visual / 44 hit Neutral or contextual. Kebab, close, bookmark, 
toolbar.
State Required behavior
Default Clear label beginning with an action verb when possible.
Hover Slightly darker fill or subtle surface/border change; no scale.
Focus Visible focus ring independent of hover.
Pressed Color/opacity change; do not visually jump.
Disabled Reduced contrast but still readable; cursor/state 
communicates unavailable. Hide only when action is 
irrelevant.
Loading Keep width stable; replace/augment icon with spinner; label
describes ongoing action when useful.
Success Prefer toast/inline result rather than turning the button 
permanently green unless semantic state changed.
<PARSED TEXT FOR PAGE: 13 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 13
14. Form controls and inputs
Forms prioritize clarity and recoverability. Labels are persistent above controls; placeholder text is 
example/help, never the only label. Default desktop height is 40–44px. Inputs use white surfaces, neutral 
borders and a clear blue focus ring.
Component Purpose Key behavior
Text input Single-line text; optional 
leading/trailing icon; helper and error 
below.
Default, hover, focus, filled, disabled, 
error, loading if async validation.
Textarea Auto-grow from ~104px to sensible 
max.
Character count only when a real limit 
exists.
Select Small static option set. Use native-like keyboard semantics; do 
not fake with arbitrary div menus.
Combobox Searchable option set >8 or remote 
lookup.
Keyboard navigation, loading/no￾results/error.
Checkbox Independent multi-select or 
acknowledgement.
Indeterminate supported for group 
selection.
Radio Mutually exclusive visible options. Use when choice set is small and 
comparison matters.
Toggle Immediate binary preference. Never use for multi-step save that 
requires confirmation.
Date/time Locale-aware scheduling. Keyboard editable; timezone/context 
visible where relevant.
Class code Large/paste-friendly code entry. QR companion on desktop; clear 
invalid/expired state.
File uploader Drag/drop + browse; 
progress/processing.
Validation, cancel, retry and multi-file 
states.
15. Feedback, status and system messaging
Feedback belongs near the user’s action whenever possible. Toasts are for transient confirmation or non￾blocking background events, not for validation or failures requiring a decision. Banners are used for 
page/session-wide conditions such as offline mode or degraded live connection.
Component Use Avoid
Inline validation Field-specific correction. Toast-only form error.
Inline alert Scoped feature issue with recovery 
action.
Persistent global banner for a local 
preview failure.
Page banner Offline, incident, permission context 
affecting the page.
Routine success.
<PARSED TEXT FOR PAGE: 14 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 14
Component Use Avoid
Toast Saved, copied, background process 
complete, non-blocking error.
Long instructions or actions user must 
compare.
Progress Upload/processing/long task. Infinite spinner when a meaningful 
stage/progress can be shown.
Skeleton Initial content shape while fetching. Replacing already rendered data 
during background refresh.
Empty state Explain why empty and offer one 
useful next step.
Decorative illustration with no 
action/context.
16. Overlays and transient UI
Overlays should not become hidden navigation. Modals are for focused decisions that should block 
background interaction; drawers are for contextual editing/details while preserving page context; 
popovers/menus are for compact secondary actions; bottom sheets adapt contextual tools to mobile.
Overlay Max intent Key requirements
Modal Critical confirmation or short focused 
form.
Focus trap, labelled title, Escape 
behavior, focus restoration, no nested 
modals.
Drawer Contextual detail/edit/share panel. Preserve underlying page state; 
desktop right side, mobile full/bottom 
sheet as appropriate.
Popover Small settings/options. Anchored, keyboard navigable, closes 
on outside/Escape.
Menu Command list. Verb-first actions, destructive 
separated, keyboard arrows.
Tooltip Clarify unlabeled control. Not interactive content; does not 
replace accessible name.
Bottom sheet Mobile contextual 
controls/resources/Q&A.
Drag/close accessible; safe-area 
padding.
Command palette Global search/jump. Keyboard shortcut, recent items, 
categorized results.
17. Core content primitives
Content primitives establish a shared visual grammar for lists without forcing every domain object into a 
generic card. Rows are preferred when scanning or comparing; cards are used when preview/content 
requires more surface. Ordinary list rows inside a parent panel are often borderless with dividers rather 
than nested rounded cards.
<PARSED TEXT FOR PAGE: 15 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 15
Primitive Anatomy Behavior
Object row Leading identity title/meta → →
optional status actions. →
Entire row may open object when no 
conflicting controls; hover stays subtle.
Preview card Preview/media title/meta → →
status/actions.
Use when visual resource preview 
materially aids recognition.
Section header Title + optional one-line context + one 
secondary link/action.
Avoid multiple colored actions.
Metadata line Compact icon/text separators. Use text separators/dots sparingly; 
never overload with six unrelated 
facts.
Status badge Short semantic state. Color + text; status-only pill.
Timeline item Time marker + content + state/action. Stable vertical axis; current item gets 
modest emphasis.
18. Class and schedule components
18.1 Class Switcher / Class Row
Class access should communicate name, relevant subject/institution context, student count and 
live/upcoming state without decorating every class with a unique brand color. A small semantic/accent dot
is acceptable; the class identity is textual.
State Presentation
Default White/neutral row/card with class name, context and count.
Selected/current Blue border or pale blue surface; do not fill the whole card 
with saturated color.
Live Red LIVE label plus Join/Open action as appropriate.
Upcoming Optional time and subtle upcoming badge.
Archived Muted text, no primary start action.
No schedule No fake time; show the next useful class action.
18.2 Schedule Timeline
Teacher schedule uses a chronological vertical rhythm rather than a dense data table. Time is visually 
stable on the left; class identity and context occupy the main column; action stays aligned right. The next 
item receives a pale highlight and semantic dot, not a large colored block.
<PARSED TEXT FOR PAGE: 16 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 16
19. Resource components
Resources are central to Kakshya, so resource components are richer than ordinary file rows. The system 
distinguishes resource identity, readiness, visibility and presentation state. Preview should lead 
recognition; icons support it.
Component Required anatomy Important states
Resource Row type icon, name, metadata, 
thumbnail/preview, context 
menu/quick action.
Uploading, processing, ready, failed, 
private, present-only, class-visible, 
offline.
Resource Preview content stage, page/slide position, 
zoom/fit, bookmark, open/present.
Loading, ready, unsupported preview, 
version changed, permission denied.
Resource Tile larger thumbnail + title + last used + 
quick present/share.
Selected, current, processing, error.
Upload Queue file name/type, progress, cancel/retry, 
processing state.
Queued, uploading, processing, failed, 
ready.
Visibility Control Private / Present-only / Class-visible + 
Download toggle when applicable.
Permission explanation and 
confirmation for risky changes.
Bookmark label, page/slide/position, last taught 
marker.
Current, stale after version change, 
deleted.
19.1 Today’s Desk
Today’s Desk is a teaching-specific resource collection, not another permanent folder. It contains pinned 
resources for the current session/class, clearly marks the current resource, and supports quick 
add/remove without modifying the underlying library. In live mode it becomes a 240–280px collapsible 
rail on wide screens.
20. Student, assignment and session components
Component Teacher variant Student variant
Assignment Row Title, due, submission counts, status, 
context menu.
Title, due, submitted/draft/late status 
and Open action.
Submission Form Review context or feedback tools. Instructions, response/file area, 
draft/save/submit confirmation.
Roster Row Student name, membership/invite, 
attendance/presence context.
Not exposed as a general peer 
directory unless product requires.
Session Row Date/time, mode, attendance, resources
used, open record.
Past/upcoming context where useful; 
no teacher analytics.
Notification Row Event, class, timestamp, deep link, 
unread.
Same primitive with role-appropriate 
copy.
<PARSED TEXT FOR PAGE: 17 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 17
21. Teacher Home composition pattern
Teacher Home is a signature composition and should not degrade into a generic dashboard. Its job is to 
orient the teacher around the next teaching event. The expected order is date/context, next class, prepared
resources, today’s schedule, needs-attention items and quick class access. Metrics appear only if they 
directly drive an action.
Region Purpose Design constraint
Page intro Establish date and short useful status. No generic “Good morning” hero copy; 
keep compact.
Next class Dominant class identity, time/location, 
start action and resume teaching 
context.
Largest working region; one primary 
green Start action; avoid oversized 
empty card.
Prepared resources Show what can be used immediately. Actual thumbnails; names must not 
truncate at normal desktop widths.
Schedule Scan the remainder of the day. Timeline rhythm, compact rows, 
current item modestly highlighted.
Needs attention Only actionable events. No activity feed filler.
Class switcher Quick access to classes. Compact, secondary to next class.
Homepage test At a glance, a teacher should know what starts next, how soon, where they stopped 
teaching, which resources are ready, and the single action that starts the class. If that takes scanning 
five equal cards, the page has failed.
22. Class workspace pattern
Once inside a class, the class header owns persistent identity while local tabs answer distinct jobs: 
Overview, Resources, Students, Assignments and Sessions. Global navigation remains visible outside live 
mode but should not compete with the class header. Tabs do not become dashboard cards.
Area Content
Class header Name, optional institution/subject context, next/live state, 
primary Start/Post action, overflow menu.
Local navigation Overview, Resources, Students, Assignments, Sessions; 
announcement entry may live in Overview or dedicated 
context based on volume.
Overview Live/next session, latest announcement, recent/next 
teaching resources, due actionable work.
<PARSED TEXT FOR PAGE: 18 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 18
Area Content
Resources Search/filter + resource list/grid; Present/Add Resource 
primary actions.
Students Invite action, roster, membership/presence/attendance 
context.
Assignments Create action, draft/active/closed groupings; submission 
status.
Sessions Chronological session records; mode, attendance, resources 
used, interrupted state.
23. Live classroom component system
Live mode is visually and behaviorally distinct. Global navigation disappears. Dark supporting chrome 
frames a bright stage. Material, not webcam video, owns the majority of the viewport. Controls remain 
stable so the teacher can develop muscle memory.
Component Anatomy Rules
Live Top Bar class title, LIVE state/timer, connection,
attendee count, End class.
Persistent; End separated and red; no 
global search/nav.
Today’s Desk Rail pinned resources, current indicator, 
Add resource.
240–280px wide desktop; collapsible; 
resource switch must be fast.
Presenter Stage active 
PDF/slide/image/whiteboard/screen 
share.
Largest region; neutral content canvas;
current state unambiguous.
Presenter Toolbar page/slide navigation, zoom/fit, 
bookmark, pointer.
Context-specific only; stable location.
Participant/Q&A Rail teacher video, participants, hands, 
questions.
Secondary; collapsible; video does not 
dominate stage.
Control Dock mic, camera, present, whiteboard, 
share, more.
Large hit targets; semantic media 
states; stable order.
Reconnect Banner network status, preserved state, retry. Non-modal while teaching can 
continue.
23.1 Live color and hierarchy
Live chrome uses deep night/navy surfaces around a light stage. Blue remains informational, green 
indicates connected/ready where useful, amber indicates degraded quality, and red is reserved for 
LIVE/end/error. The stage should not inherit dark theme if the teaching content is a document; documents 
remain bright and legible.
<PARSED TEXT FOR PAGE: 19 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 19
24. Presenter, annotation and whiteboard components
24.1 Presenter Toolbar
The toolbar adapts to resource capabilities. Page navigation appears for paginated documents; zoom/fit for
images/PDF; bookmark where teacher position can be saved. Disabled controls are explained if a 
capability is unsupported rather than leaving ambiguous icons.
24.2 Annotation Toolbar
Tool Behavior
Pen Color/width selection in expandable options; last used 
choice remembered per session.
Highlighter Transparent stroke with limited accessible palette.
Arrow Click/drag directional annotation; selectable afterward if 
editing is supported.
Text Inline text annotation with readable minimum size and 
keyboard access.
Eraser Object/stroke erase; does not alter source document.
Undo / Redo Always visible or keyboard shortcuts; state disabled when 
unavailable.
Clear page Destructive confirmation when annotations would be lost.
Annotations sit in a vector overlay aligned to resource coordinates. Selection/focus visuals are separate 
from presentation output. Teacher-private annotations should be distinguished from annotations 
broadcast to students if that mode is introduced.
24.3 Whiteboard
The whiteboard provides a large clean canvas with the same annotation tool family plus optional 
shapes/grid/background. A faint dot/grid pattern may be enabled at very low contrast. Switching from a 
PDF to whiteboard and back must preserve both positions. Whiteboard controls should not be wrapped in 
decorative floating cards that cover working space.
25. Student live and mobile components
Student live UX is stage-first and much simpler. The shared material fills most of the mobile screen. 
Teacher video is small/optional. A clear Follow Teacher indicator tells the learner whether their view is 
synchronized. If they browse a document independently, a persistent one-tap “Return to teacher” action 
appears.
<PARSED TEXT FOR PAGE: 20 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 20
Component Mobile behavior
Live header Compact class title, connection/live state; no teacher 
administrative controls.
Stage Fits width, supports pinch/accessible zoom if allowed; page 
position visible.
Follow state Visible but quiet while following; prominent return action 
when independent.
Raise hand / Ask Primary student interaction controls; bottom dock or sheet.
Resources/Q&A Bottom sheet to avoid permanently shrinking the stage.
Low bandwidth Teacher material preserved; teacher video/audio quality 
can reduce before document synchronization is sacrificed.
26. Settings and support components
Settings use a narrow reading/form column rather than dashboard panels. Labels and explanations matter
more than visual decoration. Support tools may use compact tables, filters and detail drawers because 
their job is operational scanning, but they still use the same typography, focus and semantic-state system.
Pattern Specification
Settings navigation Compact vertical sections; current section clear; mobile 
becomes list/back flow.
Setting row Label + concise explanation + control; avoid toggles without 
explanation.
Danger zone Separated lower section; destructive actions explicit and 
confirmable.
Support lookup Dense search + results + support-context banner; desktop 
only.
Audit row Actor/action/target/time with filters; monospace IDs only 
where necessary.
Incident timeline Status, time, affected service and mitigation; semantic 
red/amber/green carefully applied.
27. Component states and behavior matrix
Production components are not complete with a single Figma frame. Every interactive component 
documents the states that materially affect behavior. Storybook should expose the same state set so visual 
QA can verify implementation.
<PARSED TEXT FOR PAGE: 21 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 21
Component family Minimum states
Button default, hover, focus, pressed, disabled, loading; 
danger/semantic variants as applicable.
Input empty, filled, hover, focus, error, disabled, read-only, async 
validating if used.
Resource loading, uploading, processing, ready, failed, private, 
present-only, class-visible, downloaded/offline.
Class default, selected, upcoming, live, archived, no-schedule.
Assignment draft, active, due-soon, late, submitted/closed depending 
role.
Live connection connecting, connected, degraded, reconnecting, failed, 
ended.
Presenter loading, ready, switching, unsupported preview, annotation
active, independent/follow state student-side.
Overlay opening, open, closing, blocked/validation state where 
relevant.
28. UX writing and content rules
Copy should sound like a professional teaching tool. It is direct, specific and calm. Interface labels use 
familiar classroom language and avoid internal system terminology. Buttons use verbs. Error messages 
explain what happened and what the user can do next without blaming the user.
Rule Good Avoid
Specific action Start class Proceed / Continue
Specific object Share resource to 3 classes Submit
Recovery Couldn’t load this PDF. Retry, or 
present another resource.
Something went wrong.
Network Connection is unstable. Your current 
page is preserved while we reconnect.
Network error 1006.
Permission This resource is present-only. Students 
can see it while you present, but 
cannot open it afterward.
Restricted.
Empty No resources yet. Upload one or reuse 
a resource from your Library.
Nothing here.
Avoid motivational slogans inside working screens. They consume attention without helping the teacher 
act. Marketing language belongs in onboarding/marketing contexts, not beside schedules, resources or live
controls.
<PARSED TEXT FOR PAGE: 22 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 22
29. English/Nepali localization behavior
The design system treats Nepali as a first-class interface language, not a later translation overlay. 
Components are tested with Devanagari text, longer translations and mixed-language user content. 
Dates/times may be localized according to product preference, but the design must not assume a specific 
calendar implementation until product requirements define it.
Area Localization rule
Buttons/tabs Allow wrapping only where acceptable; otherwise define 
safe max labels and responsive alternatives.
Inputs Labels may occupy two lines; helper/error moves naturally 
below.
Navigation Expanded rail must tolerate Nepali labels; collapsed rail 
uses tooltips accessible by keyboard.
Numbers/time Use locale formatter; tabular numerals where alignment is 
needed.
User content Do not transform teacher/student names or class titles; 
render Unicode faithfully.
Fonts Noto Sans Devanagari fallback; test weight/line height 
visually.
30. Figma architecture and variables
Figma is structured to mirror the code system. Production components live in one component library file 
or library section; explorations are archived separately so designers cannot accidentally use obsolete 
components. Variables use semantic naming and modes where live-specific overrides are real.
Figma page Contents
00 Foundations Color, type, spacing, grid, radius, elevation, motion, icon 
rules.
01 Components Primitives and component variants with states/properties.
02 Patterns Shells, headers, lists, forms, feedback, empty/error/loading 
patterns.
03 Teacher Teacher Home, Classes, class workspace.
04 Live Preflight, Teaching Desk, presenter, annotation, whiteboard,
reconnect, summary.
05 Resources Library, detail, upload, share, permissions, search.
06 Student Student home/class/resources/assignments/live.
07 Shared & Settings Notifications, search, profile, preferences, help.
<PARSED TEXT FOR PAGE: 23 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 23
Figma page Contents
08 Support Operations-only screens.
09 Prototypes Dated research/test prototypes.
10 Archive Superseded explorations; never source production 
instances.
30.1 Component naming
Button / Primary / MD / Default
Button / Success / MD / Loading
Input / Text / MD / Error
Navigation / Rail / Item / Active
Class / Row / Upcoming
Resource / Row / Ready
Resource / Preview / PDF
Live / TopBar / Teacher
Live / PresenterStage / PDF
Live / AnnotationToolbar / Expanded
Student / LiveStage / Following
Feedback / Reconnecting / Warning
Figma component properties should represent `state`, `size`, `icon`, `label`, `density`, `role` or similarly 
meaningful dimensions. Do not create duplicated detached variants for each screen.
31. Storybook and code mapping
Storybook is the engineering mirror of the Figma component library. Component names and variant 
terms should align closely enough that a designer can ask for `Resource / Row / Processing` and an 
engineer can find the matching story. Stories are not demo pages; they are state contracts.
Story requirement Expectation
Core states All required states from this specification represented as 
controls/individual stories.
Viewport Desktop, tablet and mobile viewports for responsive 
components.
Accessibility Automated a11y addon/check plus keyboard notes for 
complex widgets.
Network/data MSW scenarios for loading/empty/error/processing where 
component depends on server state.
Visual regression Snapshot high-value stable stories; intentional changes 
reviewed.
Design link Link to Figma component or documentation when 
available.
<PARSED TEXT FOR PAGE: 24 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 24
31.1 Tailwind implementation rule
Tailwind utility classes are an implementation mechanism, not the design language. Reusable components
consume semantic CSS variables or a token bridge in the Tailwind configuration. Feature files should not 
repeatedly encode raw `#155EEF`, arbitrary `rounded-[17px]`, or one-off shadows. If a value is part of the 
system, give it a token or component abstraction.
32. Design QA and visual regression
Design QA reviews the rendered product at intended browser zoom and representative viewport sizes. It 
is not enough to compare code to a static Figma frame at a different effective viewport. The QA matrix 
includes English and Nepali content, realistic long resource/class names, empty/error/loading states, 
keyboard focus, 200% zoom and reduced motion.
Gate Pass criteria
Hierarchy Primary action and primary content are unmistakable; 
secondary panels do not compete.
Density No cramped labels/truncation at standard viewport; no 
oversized empty panels.
Typography Weights/sizes follow tokens; metadata does not visually 
compete with titles.
Color Semantic use is consistent; no decorative rainbow 
treatment.
Content realism Long names, real thumbnail ratios, 0/1/50+ items and 
processing states tested.
Responsive Layout intentionally re-composes at breakpoints; no 
squeezed desktop two-column layout.
Accessibility Focus visible, keyboard works, contrast passes, 
labels/names correct.
Motion Transitions match tokens; reduced-motion behavior 
verified.
Visual regression Critical Storybook stories and selected routes have reviewed
baselines.
Appendix A. Token reference
Token Value Meaning
color.bg.canvas #F4F7FB Default management canvas.
<PARSED TEXT FOR PAGE: 25 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 25
Token Value Meaning
color.bg.surface #FFFFFF Primary working surface.
color.bg.subtle #F8FAFD Grouped/hover/subtle selected area.
color.text.primary #0D1730 High-emphasis text.
color.text.secondary #667085 Metadata/supporting text.
color.border.default #DDE4EE Default border/divider.
color.brand.primary #155EEF Brand/navigation/information.
color.status.success #12B76A Start/ready/success/connected.
color.status.danger #F04438 Error/live/destructive.
color.status.attention #F59E0B Attention/warning/due soon.
color.status.secondary #7A5AF8 Rare secondary categorical state.
color.live.chrome #101828 Live supporting chrome.
radius.control 8–10px Inputs/buttons.
radius.row 10–12px Rows/compact cards.
radius.panel 12–16px Major panels.
motion.fast 100ms Hover/focus.
motion.standard 160ms Common state transition.
motion.panel 220ms Drawer/resource contextual transition.
motion.room 300ms Live room entry.
Appendix B. Component inventory
Family Production components
Actions Button, IconButton, SplitAction if justified, ActionMenu.
Inputs TextInput, Textarea, Select, Combobox, Checkbox, Radio, 
Toggle, DateTime, ClassCode, FileUploader.
Navigation GlobalRail, TopBar, StudentBottomNav, LocalTabs, 
Breadcrumb, CommandSearch.
Feedback InlineAlert, Banner, Toast, Skeleton, EmptyState, Progress, 
Offline/Reconnect, PermissionNotice.
Overlays Modal, Drawer, Popover, Menu, Tooltip, BottomSheet, 
CommandPalette.
Content ClassRow/Card, ResourceRow/Tile, AssignmentRow, 
SessionRow, Announcement, RosterRow, NotificationRow, 
Timeline.
<PARSED TEXT FOR PAGE: 26 / 26>
KAKSHYA / FRONTEND DESIGN SYSTEM & COMPONENT SPECIFICATION
Design System / Components v1.0 • Page 26
Family Production components
Resource ResourcePreview, UploadQueue, Bookmark, 
VisibilityControl, ShareClassPicker, ProcessingBadge.
Teaching LiveTopBar, TodaysDesk, PresenterStage, PresenterToolbar, 
AnnotationToolbar, Whiteboard, ParticipantRail, 
LiveControlDock, FollowIndicator.
Student JoinLiveCard, DueItem, SubmissionForm, DownloadState, 
StudentLiveControls.
Support LookupResult, SupportContextBanner, IncidentTimeline, 
AuditRow/Detail.
Appendix C. Responsive collapse matrix
Pattern ≥1440 1024–1439 768–1023 <768
Teacher nav Expanded rail Expanded or compact Compact/drawer Drawer; teacher 
mobile secondary.
Teacher Home 2-column 
main/support
2-column if min 
widths hold; 
otherwise stack
Single column Single column, next 
class first.
Class workspace Header + tabs + wide 
content
Same with tighter 
gutters
Tabs scroll, single 
content column
Mobile hierarchy.
Library List/grid + filters List/grid List + filter drawer Single list + sheets.
Live teacher Stage + 1–2 rails Stage + one collapsible
rail
Stage + drawers Not primary 
authoring target.
Student live Wide stage + slim 
controls
Wide stage Stage-first Stage-first + bottom 
sheets.
Appendix D. Component acceptance checklist
A component may enter the production library only when its intended role is documented, anatomy is 
stable, text/content constraints are known, desktop/mobile behavior is defined, required interaction states 
exist, keyboard/focus behavior is correct, screen-reader labeling is understood, loading/error/empty states 
exist where data-driven, tokens rather than arbitrary values are used, Storybook stories cover meaningful 
variants, and visual regression has an approved baseline. A page-specific rectangle copied into three 
routes is not a design-system component.
Final design-system standard Does the system help Kakshya look like one mature product while giving 
teaching workflows enough specialized behavior to feel purpose-built? If a component is generic enough 
to erase the teaching job—or bespoke enough to bypass the system—it needs redesign.
