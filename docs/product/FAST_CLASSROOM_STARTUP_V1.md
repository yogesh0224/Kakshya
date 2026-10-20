# Fast startup for joined and teaching classes — V1

## Report

Teacher reports refresh sometimes takes 60+ seconds and enrolled/owned
classes appear late or initially appear empty. This is a significant
in-person classroom usability and trust problem.

## Issues fixed

1. React's root App awaited both the authenticated identity **and the full
   class directory** before mounting any route. A slow `/api/classes/`
   stalled even unrelated pages.
2. The class-list Django serializer performed a separate membership role
   and student-count query for every class. The new class-list queryset
   annotates both values so the response uses a bounded number of SQL
   queries even for 12+ classrooms.
3. Class lists relied on localStorage reads; changing the cache did not
   consistently re-render the currently open Home / Classes / Learning
   route (especially `useMemo` in UnifiedClassesPage).
4. A transient class-request exception or server 5xx **erased the
   existing class and membership cache**, incorrectly showing no classes.
5. On a Django outage the authentication refresh could wait
   indefinitely and then clear the local session even though the cookie
   might still be valid.

## Revised loading contract

- Session verification is still mandatory before rendering private class
  data. The app paints as soon as `/api/auth/me/` returns successfully,
  and refreshes `/api/classes/` **in the background**. It still begins
  the class fetch in parallel with auth if a cached Django identity exists.
- Existing class lists paint immediately once identity is verified.
- The dashboard shows **Updating your joined and teaching classes…** while
  fresh data is in flight; it never claims there are no classes while
  an initial fetch is pending.
- A slow/failing class refresh retains the last confirmed class list
  and offers **Retry classes**. Invalid authentication status 401/403
  still clears class access appropriately.
- Class reads time out after 15 seconds instead of indefinitely blocking
  the UI. Session verification times out after 12 seconds and offers a
  visible **Retry connection** rather than silently logging the user out
  on an outage. Explicit 401/403 still signs out.
- Login and registration launch class loading in the background so they
  don't wait for a full directory response either.
- Frontend public landing resources are loaded only when visiting the
  public landing route.
- No database schema changes or new migration required.

## Local acceptance

1. Pull branch, start Django and Vite normally; keep developer tools open
   on the **Network** tab.
2. While signed in as a teacher with classes, refresh `/app` or
   `/classes`. Verify that the workspace appears right after
   `/api/auth/me/` and that a delayed `/api/classes/` does **not**
   freeze the entire page.
3. Open `/classes?view=teaching` and `/classes?view=learning`.
   Both should update when the class response completes, without another
   refresh.
4. Use a newly signed-in account with no cached class data. It should show
   **Updating your joined and teaching classes…** before it shows any
   empty-class copy.
5. Simulate a slow class endpoint in Chromium DevTools → Network →
   throttling. Existing confirmed classes must remain visible.
6. Stop Django temporarily and refresh the class directory: the last
   confirmed classes must remain; **Retry classes** must work once Django
   is back. If stopping Django before auth verification, expect a
   **Retry connection** verification screen instead of silent logout.
7. Check both laptop and narrow/mobile widths. New class memberships
   added in another tab should update without hard refresh.
8. For actual measured performance, compare Network request timings
   for `/api/auth/me/` and `/api/classes/` before and after.
   Browser hot/cold builds and local machine disk/antivirus slowness
   require separate investigation if these endpoints are both fast.

## Limitations

This prevents class-list requests from blocking the whole app and
reduces their SQL cost. It does not guarantee a fixed total reload
time if `/api/auth/me/` itself remains slow, Django startup stalls
or Vite cold compilation takes a long time. These must be measured
locally, not inferred from CI timing.
