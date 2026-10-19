# Kakshya backend

Django + Django REST Framework + PostgreSQL provide the server-side source of truth for authentication, class membership, teaching sessions, annotations, whiteboards, and committed Class Memory.

## Why this shape

Kakshya uses one neutral account identity. Teaching access is an entitlement, not a permanent account role. Teacher/student relationships are class-scoped memberships.

A teaching session is mutable while it is active. Ending the session commits an immutable Class Memory snapshot containing the teaching order, whiteboards, and annotation documents. The live transport can later move to WebSockets without changing this persistence model.

## Local setup

Install and start PostgreSQL **on your computer**, without Docker, using
[the local PostgreSQL tutorial](../docs/development/LOCAL_POSTGRESQL.md).
Create the `kakshya` database and login role there before running migrations.

Copy `backend/.env.example` to `backend/.env` and set the actual PostgreSQL
password. Django loads this file through `python-dotenv` (installed by
`backend/requirements.txt`). Local development uses PostgreSQL by default.

Create a virtual environment and install dependencies:

```bash
python -m venv backend/.venv
source backend/.venv/bin/activate
pip install -r backend/requirements.txt
```

With `backend/.env` configured, run:

```bash
python backend/manage.py migrate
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
