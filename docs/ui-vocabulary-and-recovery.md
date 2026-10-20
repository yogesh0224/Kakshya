# Kakshya UI vocabulary and recovery states

Use these terms consistently across teacher/student journeys, without introducing assignment, remote-class or ERP wording.

| Term | Meaning | Location |
| --- | --- | --- |
| **Classes** | Teaching and enrolled learning classes | Workspace navigation |
| **My Library** | Teacher-owned material collection | Teacher navigation |
| **Shared Materials** | Aggregated resources permitted to a student | Student navigation |
| **Lesson** | One teaching session | End summary / Past lessons |
| **Class Memory** | Preserved teaching position, ink, moments and context for one saved lesson | Lesson review |
| **Class notebook** | Chronological list of saved Class Memories | Student study |
| **Follow Class** | Read-only, in-person live stage for a student | Student class |

Use `src/lib/workspaceVocabulary.js` for navigation labels. Class-level teacher tabs can say **Past lessons** for the chronological class archive. Keep one contextual primary action at a time: e.g. **Start teaching** only for an active, eligible teacher; **Follow Class** only for an active, verified Django session.

## Active route recovery contract

The shared `RouteStatusPanel` distinguishes **loading**, **empty**, **filtered-empty**, **offline**, **denied/forbidden**, **missing**, **paused**, **archived**, and **unavailable**. A loading or failed backend check is never a confirmed empty list. Provide a safe back route; show Retry for reversible errors, but don't imply retry grants permissions. Use `role="status"` and `aria-busy` for loading, `role="alert"` for errors. Previously loaded browser content must be labeled as stale until authenticated by Django.

## Keyboard checks

Mobile drawer: opening focuses Close; Tab and Shift+Tab stay inside; Escape closes; close restores focus to the menu opener. Route navigation closes the drawer. Test both student and teacher accounts at 320/390/768px and 200% browser zoom, including Class code copy feedback and blocked class links. Preserve the restored public `/` and approved signed-in Home `/app` designs.
