# First-browser-load optimization — October 28, 2026

## Reported symptom
The owner reports a local-development first browser load taking over 30 seconds. No independent before/after timing has been recorded.

## Changes
- Root router now dynamically imports separate public and authenticated app modules.
- Homepage, login/register and password reset pages render without waiting for the Django session endpoint.
- Authenticated workspace, password-change and join-code routes remain behind the existing verified session boundary.
- Home and Classes are route-lazy; authentication form code is only loaded when needed.
- Removed external Google Fonts stylesheet. Kakshya already bundles Manrope and Noto Sans Devanagari locally.
- Coalesced pending auth and first class-list requests to avoid duplicate StrictMode development fetches.
- Added startup regression tests.

## Local acceptance
1. From this branch, run npm ci and npm run check.
2. Start Django on port 8000, then start Vite on port 5173.
3. Restart Vite and capture the first page load in Chrome DevTools Network / Performance; compare to a warm browser refresh.
4. With Django stopped, opening the public homepage and login/register forms should still work. Opening /app should show the session-verification error with Retry; it must not expose cached private classes.
5. Confirm sign-in, logout, password-change, class join, class list, live teaching and public-to-private navigation.
6. Record timings for JavaScript module loading, page paint, /api/auth/me/ and /api/classes/ on your own machine.

## Limits
This reduces cold-start work and public-route blocking; it does not prove the 30-second delay is fixed. If Vite or Django startup remains slow, profile those services locally.
