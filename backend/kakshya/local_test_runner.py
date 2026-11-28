"""Refuse reuse/destruction of a pre-existing database in local test runs."""
from django.core.exceptions import ImproperlyConfigured
from django.db import connection
from django.test.runner import DiscoverRunner


def verify_disposable_target():
    name = connection.settings_dict["TEST"]["NAME"]
    # Read-only metadata query on the configured local development connection.
    with connection.cursor() as cursor:
        # inet::text includes the address mask (e.g. 127.0.0.1/32).
        # PostgreSQL host(inet) returns only the address; retain exact checks.
        cursor.execute("SELECT current_database(), host(inet_server_addr()), current_user")
        actual_db, server, role = cursor.fetchone()
        if actual_db != connection.settings_dict["NAME"]:
            raise ImproperlyConfigured("Connected PostgreSQL database does not match configured development database.")
        if server not in {"127.0.0.1", "::1"}:
            raise ImproperlyConfigured("PostgreSQL server address is not an approved loopback address.")
        if role != connection.settings_dict["USER"]:
            raise ImproperlyConfigured("Connected PostgreSQL role does not match the configured local role.")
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
