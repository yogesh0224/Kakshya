# Classroom setup — local UI review (November 8, 2026)

Scope: coordinator classroom setup UI, disabled-service feedback, and the board lobby refresh guard. This is a **local development review**, not a release or production deployment. The per-period teaching PIN unlock is still unavailable.

## Why the 404 happens

The route `/api/institutions/{org}/classes/{class}/class-shifts/` exists in `backend/classroom_access/urls.py`. Django's `CoordinatorAccessView.initial()` intentionally returns HTTP 404 with `Institution classroom access is not enabled.` while `KAKSHYA_CLASSROOM_ACCESS_ENABLED` is false (the default). The former frontend treated every 404 as an identical unavailable-service message. The updated backend exposes an **authenticated, read-only** `GET /api/classroom-access/status/`, which works without classroom tables and returns `{"coordinator_setup_enabled":false}` when the flag is off. The frontend checks this first instead of issuing a known-failing class-shifts request. If the status route is absent on an older backend, it falls back to the original URL without assuming every 404 means disabled.

**Do not enable the flag against an existing PostgreSQL database with unapplied classroom migrations.** Doing so can cause missing-table errors. Never run migrations against the owner's persistent database without a reviewed backup and explicit approval.

## Verify the UI safely without a database change

From a clean checkout/worktree of `fix/classroom-local-doctor-compact-state-20261108` (both Django and Vite must run from the **same** checkout):

```cmd
npm ci
npm run check
python scripts\no_db_verify.py
python scripts\classroom_local_doctor.py
python -m unittest discover -s tests -p test_no_db_verify.py -v
python -m unittest discover -s tests -p test_classroom_local_doctor.py -v
python backend\manage.py check
```

These commands do not migrate or create a PostgreSQL database. `npm ci` modifies only local dependencies. `classroom_local_doctor.py` checks **this terminal’s** Django settings and URL registration, not an already-running Django process. To inspect existing table names without modifying them, separately run `python scripts\classroom_local_doctor.py --check-schema` (connects to the configured database and runs read-only introspection).

For a quick visual check, open `/institutions?tab=classroom`. With the classroom feature disabled, the page will show a short unavailable state and a collapsed local setup guide. Timetable editing remains locked, intentionally. **Restart Django from the matching branch** before testing the new read-only status route; refreshing only Vite is not enough. If an unexplained 404 persists, inspect the browser Network tab’s response body and URL, without sharing cookies, password, PIN or CSRF tokens. A log line showing `404 5` does not establish the 404 cause by itself.

## Optional functional smoke test — isolated, disposable SQLite only

This test database is **new and empty**. Your current PostgreSQL institution, teachers, and classes **will not appear** in it. Confirm the named temporary SQLite file does not already exist before proceeding. If you want to test against your existing institution/class data, first create a separate, verified development **copy** of PostgreSQL and migrate the copy only (outside the scope of this UI review).

In a **new Windows CMD terminal**, from this branch's repository root:

```cmd
set "DJANGO_DEBUG=1"
set "KAKSHYA_DATABASE_BACKEND=sqlite"
set "KAKSHYA_SQLITE_NAME=%TEMP%\kakshya_classroom_ui_review_20261108.sqlite3"
set "KAKSHYA_CLASSROOM_ACCESS_ENABLED=1"
set "KAKSHYA_CLASSROOM_LOBBY_ENABLED=1"
python backend\manage.py shell -c "from django.conf import settings; print(settings.DATABASES['default']['ENGINE'], settings.DATABASES['default']['NAME'])"
```

**Stop if the printed engine is not `django.db.backends.sqlite3`, or if the database path is not the intended disposable `%TEMP%\kakshya_classroom_ui_review_20261108.sqlite3`.** Confirm that no other Django process is holding port 8000, then and only then run:

```cmd
python backend\manage.py migrate
python backend\manage.py runserver 8000
```

The migration in this CMD session creates tables **only in the separate SQLite file**, provided the preceding database-engine and path check passed. It does not read or change your existing PostgreSQL records. In another terminal start Vite (`npm run dev`). Use disposable development accounts to test coordinator setup, class selection, shifts and periods. Do **not** use or share real four-digit teacher PINs; the teaching grant is still unfinished.

Close the disposable Django process when done. Local `set` variables affect only that CMD session. Review startup settings again before any future migration commands.

## UI acceptance checklist

- [ ] Compact title, selected class and one `Manage classes` action; no marketing headline or duplicated help panels.
- [ ] `Timetable` and `Board access` are distinct; keyboard navigation, focus and 200% zoom remain usable.
- [ ] Changing dates filters the timetable, choosing a different class never displays its previous shifts.
- [ ] Shift creation, period allocation and credential/PIN actions work **only** when the isolated backend flags and migrations are available.
- [ ] If the feature is disabled, the page shows a concise unavailable state with no active setup controls; the status request responds HTTP 200 instead of a repeated expected 404.
- [ ] “Manage additional institutions” appears on the Institution Overview tab only.
- [ ] A bad class ID, a 403 and a disabled feature produce different messages.
- [ ] Credentials appear once, copy safely, and their dialog restores keyboard focus.
- [ ] Check 390px, 768px, 1440px viewport widths and Nepali/long teacher names.
- [ ] No `main` merge, deployment, persistent PostgreSQL migration or existing media deletion.

Related: [classroom specification](../architecture/INSTITUTION_CLASSROOM_ACCESS_SPEC_V1.md), [frontend phase guide](INSTITUTION_CLASSROOM_FRONTEND_V1.md), [PR #309](https://github.com/yogesh0224/Kakshya/pull/309).
