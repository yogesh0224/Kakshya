# Production diagnosis: institution application status

## What the reported screen actually proves

On 2026-11-22, the signed-in production Institutions page displayed
"The institution service could not complete this request." Localhost did not.
The browser Network capture then confirmed:

- `GET /api/institutions/` — **HTTP 200**
- `GET /api/institution-access/requests/` — **HTTP 404**
- `GET /api/notifications/` — **HTTP 200**

This confirms the applicant-status endpoint is missing at some layer of the
live frontend/proxy/backend path. It does **not** prove which layer returns the
404, or whether the backend revision is stale. A missing database migration
usually manifests as a 500 on the existing Django route, so do **not** assume
migrations are the direct cause of the observed 404.

The application endpoint is `GET /api/institution-access/requests/`, routed
through `backend/kakshya/urls.py` to
`operations.institution_onboarding_views.MyInstitutionAccessRequestsView`.
The frontend now blocks new submissions while it cannot verify existing
applications, instead of risking duplicate requests.

## Diagnose without writing to the production database

1. While signed in on `https://kakshyaa.com/institutions`, open browser
   Developer Tools > Network, refresh the page, and inspect the entry for
   `/api/institution-access/requests/`. Record **status, content type,
   request URL and timing**, not session cookies, CSRF tokens, personal
   institution data or complete request/response headers.
2. From Command Prompt, use an **unauthenticated** request to distinguish
   routing from session behavior:

   ```cmd
   curl.exe -i https://kakshyaa.com/api/institution-access/requests/
   curl.exe -i https://kakshya-production.up.railway.app/api/institution-access/requests/
   ```

   If these hosts are still in use, an unauthenticated response from the
   current Django route should be a JSON authentication rejection (typically
   HTTP 401 or 403), *not* a 404 HTML document. The Railway hostname above
   is from the repository's Cloudflare proxy documentation; verify it is still
   the actual upstream before drawing conclusions.
3. Interpret the authenticated request:
   - **404**: compare Cloudflare's `API_ORIGIN` and Pages Functions route
     with the live backend; ensure the backend revision includes
     `api/institution-access/` in `backend/kakshya/urls.py`.
   - **502, 503, 504**: investigate Cloudflare-to-Railway connectivity,
     backend service uptime, start command and upstream configuration.
   - **500**: inspect deployed Django logs and schema state. The
     `operations.0005_institution_access_requests` migration creates the
     `operations_institutionaccessrequest` table needed by this GET. If code
     was deployed without this migration, the query can fail with HTTP 500.
     This is a *hypothesis*, not a diagnosis from the screenshot.
   - **401/403**: check the signed-in session and authorization or account
     verification state; do not disable CSRF or email-verification checks.
   - **200 with unexpected data**: compare the response schema with
     `{ "results": [...] }` without publishing the private records.
4. On the actual backend environment, **read only**:

   ```cmd
   python backend/manage.py showmigrations operations
   python backend/manage.py migrate --check
   python backend/manage.py check --deploy
   ```

   `migrate --check` does not apply changes. If it reports outstanding
   migrations, first confirm a restorable production backup and review the
   migration plan with the deployment operator. Do not run `migrate`,
   `flush`, `test`, or any seed command against production based only on
   this checklist.
5. Verify a successful logged-in status request, one manual application flow
   on a non-production account, and the three CI gates before releasing the
   frontend changes. Deploying a friendlier error state does **not** repair a
   missing backend route or database schema.

## Deployment references

- Cloudflare Pages project: the configured Kakshya Pages service
  (production website `https://kakshyaa.com`).
- Pages Function: `functions/api/[[path]].js`; `API_ORIGIN` is a backend
  **HTTPS origin**, and `VITE_API_URL` should be unset when using same-origin
  proxying.
- Railway backend: verify the connected project actually has the Kakshya
  application service, not just a PostgreSQL service, before making changes.
- Keep production secrets, cookies, private application bodies and database
  credentials out of GitHub issues and shared diagnostic screenshots.
