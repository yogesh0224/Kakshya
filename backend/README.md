# Kakshya backend

Django + Django REST Framework + PostgreSQL provide the server-side source of truth for authentication, class membership, teaching sessions, annotations, whiteboards, and committed Class Memory.

## Why this shape

Kakshya uses one neutral account identity. Teaching access is an entitlement, not a permanent account role. Teacher/student relationships are class-scoped memberships.

A teaching session is mutable while it is active. Ending the session commits an immutable Class Memory snapshot containing the teaching order, whiteboards, and annotation documents. The live transport can later move to WebSockets without changing this persistence model.

## Local setup

Start PostgreSQL:

```bash
docker compose up -d db
```

Create a virtual environment and install dependencies:

```bash
python -m venv backend/.venv
source backend/.venv/bin/activate
pip install -r backend/requirements.txt
```

Export the values from `backend/.env.example` or set equivalent environment variables, then run:

```bash
python backend/manage.py migrate
python backend/manage.py seed_demo
python backend/manage.py runserver 8000
```

The React app continues to run separately with:

```bash
npm run dev
```

## Session-cookie auth

The SPA uses Django session cookies rather than storing bearer tokens in browser storage.

Before register/login requests, fetch:

```text
GET /api/auth/csrf/
```

Send the returned CSRF token as `X-CSRFToken` and use `credentials: "include"` for authenticated browser requests.

Authentication routes:

```text
POST /api/auth/register/
POST /api/auth/login/
POST /api/auth/logout/
GET  /api/auth/me/
POST /api/auth/password-reset/
POST /api/auth/password-reset/confirm/
```

## First teaching-session API

```text
GET/POST /api/classes/
GET      /api/classes/:classId/
GET/POST /api/classes/:classId/memberships/
GET/POST /api/classes/:classId/resources/

POST     /api/classes/:classId/teaching-sessions/
GET      /api/classes/:classId/teaching-sessions/active/
GET/PATCH /api/teaching-sessions/:sessionId/state/
GET/POST /api/teaching-sessions/:sessionId/whiteboards/
POST     /api/teaching-sessions/:sessionId/moments/
GET/PUT  /api/teaching-sessions/:sessionId/annotations/
POST     /api/teaching-sessions/:sessionId/end/

GET      /api/classes/:classId/memories/
GET      /api/memories/:memoryId/
```

## Teaching entitlement in local development

New accounts do not automatically receive teaching permission. Enable it explicitly:

```bash
python backend/manage.py shell
```

```python
from django.utils import timezone
from authenticate.models import TeachingEntitlement, User

user = User.objects.get(email="teacher@example.com")
TeachingEntitlement.objects.update_or_create(
    user=user,
    defaults={"enabled": True, "enabled_at": timezone.now()},
)
```

That separation is intentional: account identity, teaching capability, and class membership are different concerns.

## Current boundary

The Django project package is `kakshya`; authentication lives in the `authenticate` app. No generic `core` app is used.\n\nThis foundation uses REST for active-session state. The next backend slice should add Django Channels + Redis as transient WebSocket transport. PostgreSQL remains the durable source of truth; Redis should not store Class Memory or authoritative lesson history.

## React authentication integration

The React application uses the Django session as the authentication authority. During local development Vite proxies `/api` to Django on `127.0.0.1:8000`.

On application startup React calls `GET /api/auth/me/` before protected routes render. The browser keeps a small identity cache only so the existing UI can render synchronously while class and teaching data are migrated to the server in later slices.

Login, registration, logout, and password reset now use the `authenticate` API. Password reset uses Django's signed reset tokens. The development email backend prints reset emails to the Django console.

The `seed_demo` command creates the existing Suresh and Aarav demo identities in PostgreSQL so the current prototype screens can be exercised while server-backed classes and memberships are integrated next.
