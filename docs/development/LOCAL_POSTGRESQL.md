# Local PostgreSQL for Kakshya (without Docker)

Kakshya already uses **PostgreSQL as Django's default database**. These steps install the PostgreSQL server directly on your development laptop/desktop; Docker is not needed.

> Follow this on your own computer after pulling the latest `main`. No database or credentials are created in your machine by a GitHub commit.

## 1. Install PostgreSQL and start the service

Use a currently supported PostgreSQL release from [postgresql.org/download](https://www.postgresql.org/download/).

### Windows

1. Download the Windows installer from the official PostgreSQL downloads page. During installation include **PostgreSQL Server** and command-line tools (pgAdmin is optional), leave port at `5432`, and save the password you assign to the `postgres` administrator.
2. Confirm the PostgreSQL Windows service is running in **Services** (e.g. `postgresql-x64-18`; version may differ).
3. Launch the included **SQL Shell (psql)**, or use pgAdmin's Query Tool connected to the `postgres` database as `postgres`. If `psql` is missing from PATH, use the installed SQL Shell or add PostgreSQL's `bin` directory to PATH.

### Ubuntu / Debian

```bash
sudo apt update
sudo apt install postgresql postgresql-contrib
sudo systemctl enable --now postgresql
sudo -u postgres psql
```

### macOS (Homebrew)

```bash
brew install postgresql@17
brew services start postgresql@17
# If psql is not on PATH, use the versioned Homebrew bin directory.
psql postgres
```

If Homebrew offers a newer supported version instead, install and start that same version. The initial macOS superuser is commonly your local macOS login rather than a `postgres` role.

## 2. Create a dedicated Kakshya user and database

Run in `psql` or pgAdmin's Query Tool while connected as a PostgreSQL administrative user (the first line is a **placeholder**—choose your own long local password):

```sql
CREATE ROLE kakshya WITH LOGIN PASSWORD 'replace-with-your-local-password';
CREATE DATABASE kakshya OWNER kakshya;
```

In `psql`, exit with `\\q`. If a role/database already exists, **do not drop it**; inspect it before making changes.

Test that the app role can connect over TCP (enter the password you chose):

```bash
psql -h 127.0.0.1 -p 5432 -U kakshya -d kakshya -W -c "SELECT current_database(), current_user;"
```

If it says "connection refused", start the PostgreSQL service. If authentication fails, verify the password and local PostgreSQL authentication configuration.

## 3. Configure Django

From the **repository root**, copy the example config:

```bash
# Windows PowerShell
Copy-Item backend/.env.example backend/.env

# macOS / Linux
cp backend/.env.example backend/.env
```

Edit **`backend/.env`** (not the tracked example):

```dotenv
DJANGO_SECRET_KEY=replace-with-a-long-random-local-secret
DJANGO_DEBUG=1
KAKSHYA_DATABASE_BACKEND=postgresql
POSTGRES_DB=kakshya
POSTGRES_USER=kakshya
POSTGRES_PASSWORD=replace-with-your-local-password
POSTGRES_HOST=127.0.0.1
POSTGRES_PORT=5432
```

The password must exactly match the SQL role you created. Do not commit `backend/.env` or use these development credentials in production. The backend now installs `python-dotenv` so Django actually loads this file.

## 4. Install Python dependencies, migrate and start Django

From the **repository root**:

```bash
python -m venv backend/.venv
```

Activate it:

```powershell
# Windows PowerShell
.\\backend\\.venv\\Scripts\\Activate.ps1
```

```bash
# macOS / Linux
source backend/.venv/bin/activate
```

Then on any platform (use `python3` in place of `python` if necessary):

```bash
python -m pip install --upgrade pip
python -m pip install -r backend/requirements.txt
python backend/manage.py check
python backend/manage.py migrate
python backend/manage.py runserver 8000
```

Your Django API is now at **http://127.0.0.1:8000/api/**. Migrations create the tables in PostgreSQL, not SQLite.

To confirm in a **separate terminal with the same virtual environment active**:

```bash
python backend/manage.py shell -c "from django.db import connection; print(connection.vendor, connection.settings_dict['NAME'])"
```

Expected output includes `postgresql kakshya`.

## 5. Run the React frontend

In a second terminal at the repository root:

```bash
npm ci
npm run dev
```

Open **http://localhost:5173**. Vite forwards `/api` requests to Django on port `8000`. Keep both Django and Vite running while using Kakshya.

To create an administrator for local testing, run `python backend/manage.py createsuperuser` in a Django terminal. Teaching entitlement is separate; see [backend/README.md](../../backend/README.md).

## 6. Existing SQLite records? Back them up first

Switching `KAKSHYA_DATABASE_BACKEND` does **not** automatically copy your existing `backend/db.sqlite3` data into PostgreSQL.

1. Make a safe copy of your SQLite file **before** changing the database setting.
2. If you have real data you need, export it from your current SQLite Django environment **before switching** (for example `python backend/manage.py dumpdata --natural-foreign --natural-primary --exclude=contenttypes --exclude=auth.permission > kakshya-backup.json`).
3. Back up both SQLite and PostgreSQL before attempting import. Carefully validate foreign keys, users, media references and teaching records in a disposable PostgreSQL database before loading data into your working database. File uploads in `backend/media` need a separate backup.
4. If SQLite only contained disposable demo data, skip import and start with an empty PostgreSQL database.

Do **not** delete the SQLite file until any data you need has been migrated and verified.

## Troubleshooting / measuring startup

- **`psql: command not found`**: use the installed SQL Shell, or add PostgreSQL's `bin` directory to PATH.
- **`password authentication failed`**: compare `backend/.env` against the actual database role password. System environment variables take precedence over `.env`.
- **`connection refused`**: check the PostgreSQL service and `POSTGRES_HOST=127.0.0.1`, `POSTGRES_PORT=5432`.
- **`No module named psycopg`**: activate the right virtual environment and reinstall requirements.
- **Frontend loading slowly**: use Chrome/Firefox DevTools → **Network**, enable "Disable cache", reload, and compare the timing of `/api/auth/me/`, `/api/classes/`, and downloaded JavaScript. React code splitting and parallel class prefetch improve startup, but database/connection latency needs to be measured on your machine.
- **Backend not responding**: confirm Django is running on port 8000; a PostgreSQL installation by itself does not start Django.

PostgreSQL is a persistent service on your computer. Run Django and Vite after reboot; you do not need a Docker container.
