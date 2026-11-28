"""Refuse reuse/destruction of a pre-existing database in local test runs."""
from django.core.exceptions import ImproperlyConfigured
from django.db import connection
from django.test.runner import DiscoverRunner


def verify_disposable_target():
    name = connection.settings_dict["TEST"]["NAME"]
    # Read-only metadata query on the configured local development connection.
    with connection.cursor() as cursor:
        cursor.execute("SELECT current_database(), inet_server_addr()::text, current_user")
        actual_db, server, role = cursor.fetchone()
        if actual_db != connection.settings_dict["NAME"] or server not in {"127.0.0.1", "::1"}:
            raise ImproperlyConfigured("Unexpected PostgreSQL connection identity.")
        cursor.execute("SELECT 1 FROM pg_database WHERE datname = %s", [name])
        if cursor.fetchone():
            raise ImproperlyConfigured("Disposable test DB already exists; refuse reuse or deletion.")
        cursor.execute("SELECT rolcreatedb, rolsuper FROM pg_roles WHERE rolname = current_user")
        can_create, superuser = cursor.fetchone()
        if superuser:
            raise ImproperlyConfigured("Use a dedicated non-superuser local test/development role.")
        if not can_create:
            raise ImproperlyConfigured("Local role lacks CREATEDB. Ask the local DBA for an isolated test role.")
    connection.close()
    return name


class DisposablePostgresRunner(DiscoverRunner):
    def setup_databases(self, **kwargs):
        if self.keepdb or self.parallel != 1:
            raise ImproperlyConfigured("No --keepdb or parallel database clones in this local harness.")
        verify_disposable_target()
        return super().setup_databases(**kwargs)
