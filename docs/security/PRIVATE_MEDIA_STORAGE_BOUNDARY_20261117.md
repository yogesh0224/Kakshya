# Kakshya — private media storage boundary

Date: 17 November 2026. Branch: `security/private-media-boundary-20261117`, based on `security/resource-provenance-20261117` (draft PR #317).

## Finding and scope

The classroom resource serializer previously returned **raw storage object paths** in `storage_key` (for example, `resource-assets/<uploader>/<random>.pdf`), although browser uploads/downloads already use authenticated, membership-checked API routes. The React resource normalizer also stored this value in browser caches.

The storage design also selects `FileSystemStorage` by default, or S3-compatible storage when `KAKSHYA_STORAGE_BACKEND=s3`. The code already sets `querystring_auth=True` for S3 and does not register `/media/` in the Django URLconf. **Neither fact can guarantee privacy if the bucket, CDN, reverse proxy, or static server exposes storage bytes directly.** A guessed or leaked object key would then bypass the authorization enforced in Django.

Separately, protected resource preview JSON and institution replay metadata did not consistently opt out of HTTP caching, unlike the streamed file responses.

## Changes made (no production modifications)

1. `ResourceSerializer.storage_key` remains a compatibility field but returns an **empty string**, never a storage path or bucket key; `download_url` still points to `/api/resources/<id>/file/` and is authorized on every request. The frontend also drops `storage_key` received from older backend deployments before caching.
2. A `PrivateClassroomResponseMixin` adds `Cache-Control: private, no-store`, `Pragma: no-cache`, and `X-Content-Type-Options: nosniff` to protected resource list/detail/library/preview/file/rendered-PDF/PPTX-media APIs and institution saved-lesson detail/replay/media responses, including streaming files.
3. Storage mode now accepts **only `local` or `s3`**. Invalid values cause a startup error rather than silently switching upload storage; S3 requires a configured bucket name. Existing signed-URL S3 options are unchanged. No credentials, file names, data, schema or storage objects were modified.
4. Added no-database Django tests for serializer redaction, both JSON/streamed response headers, direct `/media/` URL resolution, and malformed storage configuration. Added a Node regression test confirming legacy server storage keys are not cached by the frontend, and extended existing DB-backed response tests.

## What was checked read-only

- GitHub branch settings: `MEDIA_ROOT` uses `KAKSHYA_MEDIA_ROOT` or Railway's volume mount path and otherwise `backend/media`; `MEDIA_URL=/media/` is a Django file-storage property, **not proof of a public web route**. `backend/kakshya/urls.py` has no `/media/` path.
- The Cloudflare Pages Function under `functions/api/[[path]].js` proxies only `/api/*` to the configured API origin. This does not establish how the separate API host handles `/media/`.
- Connected Railway environment inventory: one production environment exposes a PostgreSQL service and a PostgreSQL volume; another production environment contains no services and an unattached volume. **No Django API service, uploaded-media volume mount, or object-storage bucket was visible in those connected Railway projects.** This is not evidence that the production Django API has no storage; it means its actual host and storage are unverified.
- An unauthenticated request to a made-up `/media/` file path did not yield an inspectable response through the external browsing tool. **Do not infer an HTTP 403/404 or a secure bucket policy from that result.**

## Mandatory external storage verification before release

Do these steps in the **actual deployed API host/provider console** (not just in the repository). Do not paste private keys, cookies, presigned URLs, object keys, production file contents or passwords into issues:

1. Identify the deployed Django API service and active `KAKSHYA_STORAGE_BACKEND` and `MEDIA_ROOT` / `RAILWAY_VOLUME_MOUNT_PATH` configuration **by variable names and safe paths only**. Verify the same persistent private storage is mounted on all replicas, and files survive redeploy/restore.
2. If using a private local volume: confirm no public `/media/`, `/resource-assets/`, `/private/` or equivalent alias exists in the API host's proxy, web server or CDN. Only `/api/resources/.../file/` and the institution/board permission-checked equivalents may return private bytes. Deny direct paths *upstream*, not just in Django.
3. If using S3/R2: confirm no anonymous bucket ACL, public bucket policy, public website endpoint, Cloudflare R2 public `r2.dev` or custom-domain/worker route exposing objects. Use provider privacy settings; where supported, check AWS S3 **Block Public Access**, bucket policy status and ACLs. `querystring_auth=True` only signs Django-generated object URLs; it **does not override a bucket-wide public grant**.
4. In a staging environment, create an explicitly disposable resource and **test the same known object** with an authorized teacher and an unauthorized/student account. Protected API requests must return expected 200/403. Attempt the *actual direct object URL* anonymously and confirm access is denied. A 404 for a random nonexistent key does not prove private objects cannot be fetched.
5. Verify authorized PDF inline display still works through the API, downloaded PDFs remain attachments, resource preview/lesson replay responses have `Cache-Control: private, no-store`, and cached contents are not usable after membership revocation. Do not run destructive or unsafe production tests.
6. Keep a privately stored backup/restore procedure and check upload malware scanning/size enforcement at the actual proxy; code-level validation is not equivalent to safe file operations.

## Tests and safe local validation

From Windows CMD inside Kakshya, after fetching this feature branch:

```bat
git status --short
git fetch origin
git switch --track origin/security/private-media-boundary-20261117
npm run check
node --experimental-loader ./tests/extensionless-loader.mjs --test tests/private-resource-metadata.test.mjs
python backend/manage.py test classrooms.test_private_media_boundary --noinput
```

The last Django test module extends `SimpleTestCase` and does **not require creating a test database**; its settings subprocess imports no models or database connections. For the full resource/institution API tests, use **only a separately verified disposable Django test database**.

**Verification state:** source-level static consistency reviewed. The standalone Node test must use the repository's extensionless-import loader (the earlier direct `node --test` command omitted it and could fail during module resolution before running assertions). `npm test` and `npm run check` now include this regression under the same loader. The corrected commands and authenticated browser acceptance have **not** been executed by the assistant; the connected draft PR's GitHub Actions may not auto-run because its base is not `main`.

## Release decision

**Do not mark storage private or merge/deploy from source evidence alone.** This PR is one defense-in-depth layer. An exposed bucket or public static-media alias must be corrected in the hosting provider before releasing sensitive classroom resources.

No migrations, live data operations, repository merges, or deployments were performed.
