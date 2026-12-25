# Cloudflare Pages API proxy

The SPA and Django API can use the same browser origin by proxying `/api/*`
through a Cloudflare Pages Function. This lets the browser keep the CSRF and
session cookies on `kakshyaa.com` while the function forwards API requests to
Railway.

## Cloudflare Pages configuration

Keep the project root at `/`, build command `npm run build`, and output
directory `dist`. The root `functions/api/[[path]].js` file handles requests
under `/api/`.

Add this Pages environment variable for Production:

```text
API_ORIGIN=https://kakshya-production.up.railway.app
```

Remove `VITE_API_URL` from the Pages Production build environment so the SPA
uses relative `/api/...` URLs. Redeploy after changing the variable. Do not
set the Railway hostname as the browser API URL when using this proxy.

## Django configuration

On the Railway backend service, keep the Railway hostname in
`DJANGO_ALLOWED_HOSTS`. Include both `https://kakshyaa.com` and
`https://kakshya-production.up.railway.app` in `CSRF_TRUSTED_ORIGINS`:
Django admin POSTs originate from the Railway host itself, so trusting only
the frontend leaves admin actions blocked by CSRF origin checking. Keep
`https://kakshyaa.com` in `CORS_ALLOWED_ORIGINS`; add the Railway origin there
only if browser clients call the API directly from that origin. The function
forwards the browser's `Origin`, `Cookie`, and `X-CSRFToken` headers and
streams the upstream response, including `Set-Cookie`, back to the browser.

After deploying, verify that `/api/auth/csrf/` on `https://kakshyaa.com`
returns JSON, and that its response sets the CSRF cookie on `kakshyaa.com`.

## Authenticated edge identity (security rollout)

Before deploying the matching frontend and backend changes, generate a fresh
independent random URL-safe secret (at least 32 characters, e.g. using a
password manager or Python's secrets.token_urlsafe(48)). Configure the same
value as **KAKSHYA_EDGE_SECRET** in Cloudflare Pages Production (a server-side
secret, not VITE_*) and the Railway application service. Never put the value
in Git, a ticket, application logs, or a client bundle. Do not reuse the
Django secret or PIN pepper. Prepare both settings before the coordinated
deployment; do not redeploy the backend while uploads remain unprotected.

The Pages function overwrites identity headers, sends the Cloudflare-provided
visitor address over HTTPS, disables API response caching, and does not
follow upstream redirects. Django ignores untrusted X-Forwarded-For chains.
Only the matching edge secret can establish a visitor address. Direct
Railway traffic or an absent/mismatched secret uses the connection peer's
budget, which behind a proxy may aggregate many users. Do not compensate by
blindly increasing limits. Verify this with both deployment artifacts on a
staging environment before release, including multiple real networks and the
same NAT, session/CSRF cookies, redirect behavior, and board PIN redemption.
Do not trust other same-zone Workers to supply arbitrary visitor identity.
The header is a rate-limit identity assertion only, not account or board
authorization. Configure CDN rules to bypass cache for /api/*; no-store
headers are defense in depth, not a substitute for that rule.

Rotate the secret if exposed; coordinate both sides. During mismatch, clients
may share a rate budget but do not receive authorization or access to another
account. Keep the previous known-good paired artifacts and settings available
for rollback. Avoid enabling HTTP/HTTPS proxy trust on unreviewed ingress.
