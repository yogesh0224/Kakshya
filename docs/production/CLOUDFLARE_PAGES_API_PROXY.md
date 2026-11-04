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
`DJANGO_ALLOWED_HOSTS`. Keep `https://kakshyaa.com` in both
`CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS`. The function forwards the
browser's `Origin`, `Cookie`, and `X-CSRFToken` headers and streams the
upstream response, including `Set-Cookie`, back to the browser.

After deploying, verify that `/api/auth/csrf/` on `https://kakshyaa.com`
returns JSON, and that its response sets the CSRF cookie on `kakshyaa.com`.
