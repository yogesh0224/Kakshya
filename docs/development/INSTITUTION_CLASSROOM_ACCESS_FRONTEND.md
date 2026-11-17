# Institutional classroom frontend — navigation and UX

**Integration branch:** `integration/manage-validation-20261105` ([draft PR #309](https://github.com/yogesh0224/Kakshya/pull/309)). **Staged, not deployed**; frontend build and real-browser verification pending.

## Where the real UI lives

| Audience | Entry point | User journey |
| --- | --- | --- |
| Institution owner/coordinator | `/institutions?tab=classroom` | Choose an institution and class, use the highlighted next step to assign teachers, create shifts and periods, issue/rotate the class account and four-digit daily teacher PINs |
| Shared classroom board | `/classroom` | Enter separate class login; see today's shifts; first teacher scans a QR; the class-only lobby then highlights the first remaining period |
| First assigned teacher on a personal phone | `/classroom/activate?challenge=...` | Logged-in teacher inspects the class and shift, then expressly approves the one-time QR |

The coordinator workspace uses existing institution data and backend APIs. It deliberately does **not** create a second teacher/session pipeline. The QR is rendered in-browser by `qrcode.react`; do not send the QR secret to an external QR image service.

## Design approach

- **One primary action at a time:** Setup assistant derives a recommended next step from real selected institution-class, assigned-teacher, shift and period data. It does not assume a class login has been issued because there is no safe read API that exposes its current secret.
- **Readable at board distance:** The first remaining teaching period is emphasized directly inside the timetable, without adding another crowded dashboard or falsely presenting a locked lesson as available.
- **Accessible basic interaction:** QR dialog has labelled instructions, keyboard focus, Tab containment, Escape-to-close and focus restoration. Visible loading, errors, connected/offline messages and empty states are retained.
- **Strong separation:** Class login clears a prior personal session on that same browser; it does not give student/teacher permissions. QR approval activates a shift only. **Four-digit PIN lesson unlock, live teaching, resource access, shift end, substitute approvals and automatic device cleanup are not implemented for class mode.**
- **Private PIN delivery not yet available:** The coordinator may see an issued PIN exactly once. Do not share these codes in an institution group post; the private recipient channel remains a future feature.

## Why it may not be visible yet

The UI routes are included only on the integration branch, not production/main. You must **pull the integration branch locally** before expecting Vite to show them. The new backend APIs are disabled by default:

```env
KAKSHYA_CLASSROOM_ACCESS_ENABLED=0
KAKSHYA_CLASSROOM_LOBBY_ENABLED=0
```

The routes and layouts are visible locally without enabling those flags, but their backend-backed actions respond as unavailable. To exercise actual onboarding and QR flows, enable both flags only in an **isolated local development database**, with its migrations carefully reviewed and applied; never run the test runner against a live institution/user database. A phone QR pointing at `localhost` on your PC will not work from the phone. Use a reachable and secure first-party development URL for real-device QR trials.

## Suggested checks (Windows CMD)

From the repository root on an appropriately updated branch:

```cmd
npm ci
npm run check
```

Then run Vite (`npm run dev`) and open `http://localhost:5173/institutions?tab=classroom` in an authenticated owner/coordinator session, or `http://localhost:5173/classroom` in a separate browser profile. The latter separation reflects the real shared-board boundary.

**Do not call this production-ready** until the complete frontend checks, real-browser keyboard/mobile/board-size review and isolated PostgreSQL backend security tests pass. The GitHub connector can commit the frontend but does not itself run these local browser checks.
