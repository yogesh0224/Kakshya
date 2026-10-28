# First-time teacher journey — October 28, 2026

## Goal
Make the sequence **create class → optional teaching material → prepare first lesson** obvious without adding a forced setup wizard or new backend state.

## Flow
1. An authorized teacher with no class sees **Create your first class** as the primary homepage action. Other users still see joining or requesting teaching access according to existing entitlement rules.
2. The existing class-creation POST succeeds before navigating to the class overview. The route carries a one-time `newlyCreatedClassId` state for the success message.
3. The overview shows a **Your first lesson** guide only when the class is active, Django-backed, and both its class-resource GET and Class Memory GET succeeded. An error/timeout is *never* treated as an empty class.
4. **Add your first material** links to the authenticated class resources page with `?setup=1`. After the permission-checked resource GET, the composer opens with **Upload file** selected; Library listing is not requested until **From My Library** is selected.
5. The existing class material API must confirm the write before the page shows **Material attached** and **Prepare your lesson**. Existing visibility options and teacher-private defaults are preserved.
6. **Prepare to teach** is always available, even without materials; the preflight supports a blank whiteboard and still verifies class resources and class state before starting a session.
7. After the first Class Memory is saved, the guide is automatically absent because a lesson already exists.

## What did not change
- Django authorization, teaching entitlements or trial/session limits.
- Class material visibility defaults (new attachments remain teacher-private unless explicitly changed).
- Student access or Class Memory permissions.
- Starting a teaching session remains an explicit user action in the existing preflight.

## Local acceptance
- `npm ci && npm run check` (includes source-level guidance and verification-gating assertions).
- With PostgreSQL/Django + Vite + Playwright fixtures running, `python tests/run_browser_suite.py`, including the new 390px browser journey test.
- Sign in as an authorized, newly enabled teacher. Create a class; observe the success message after the class is confirmed, not before.
- Open **Add your first material**. The upload form should appear immediately after the resource permission-check. Try a PDF or PPTX; confirm it attaches to the class and preserves chosen visibility.
- Click **Prepare your lesson**. Confirm the material is selectable and start the in-person teaching desk.
- Create another class and choose **Prepare to teach** *without* a file; confirm the blank-whiteboard path.
- Simulate failed class-resource and Class Memory reads; verify the guide does not falsely claim the class has no material or no lesson.
- Test 390px mobile width, 200% browser zoom, retry after failed upload, and back/forward navigation.
- Save and end a lesson, return to the class overview, and verify the first-lesson guide is absent after confirmed Class Memory hydration.

## Validation caveat
The GitHub connector can review and commit code but cannot execute the user's local Django, PostgreSQL, browser or hardware environment. Source checks alone are not runtime acceptance.

## Windows browser test prerequisites
The Django backend requirements do not install Playwright. The browser CI
workflow installs it separately and also seeds dedicated teacher/learner
accounts into an **isolated** test database. On Windows, use the same Python
interpreter as the runner:

```bat
python -m pip install -r backend/requirements.txt
python -m pip install playwright==1.56.0
python -m playwright install chromium firefox
python tests/run_browser_suite.py
```

The browser suite requires Django and Vite to be running and fixture accounts
such as `ci-teacher@example.test` with matching credentials. Do not create
these CI fixtures in a production or personal teaching database. The complete
fixture setup lives in `.github/workflows/browser-ci.yml`.

A discovery count of exactly 17 for this branch corresponds to the 17 browser
modules, not the 34 declared test methods; failed imports may each be counted
as one `_FailedTest`. The runner now prints the actual import exceptions
instead of only reporting the threshold mismatch. It still refuses to pass
with fewer than 29 valid browser test cases.

## Interpreting 34-test local failures
A Windows run discovered all 34 cases but 31 stopped waiting for the login
redirect to `/app`; the authentication error test displayed **Kakshya could
not reach the authentication service**. This indicates that the browser test
environment cannot complete authenticated Django requests. A standalone Vite
homepage is not enough: the suite needs the Django proxy and the exact CI
fixture users.

Before a full run, open separate Windows terminals for Django and Vite,
then check that both direct Django and the Vite proxy return HTTP 200 and
JSON containing `csrfToken`:

```bat
curl.exe -i --max-time 8 http://127.0.0.1:8000/api/auth/csrf/
curl.exe -i --max-time 8 http://127.0.0.1:5173/api/auth/csrf/
```

`python tests/run_browser_suite.py` now tests Vite, Django CSRF, and a
**dedicated** `ci-teacher@example.test` fixture login before running the
34 tests. If the fixture login fails, check the isolated database and seed
configuration in `.github/workflows/browser-ci.yml`. This suite creates,
changes, and revokes persistent data: **never seed fixture accounts or run
the full suite against a production/personal database**. The fixture
password is a public CI-only test value, not a production credential.
