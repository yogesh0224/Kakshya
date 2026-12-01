"""Standalone acceptance policy tests; no Django, network or database."""
import unittest

from backend.operations.keop_local_acceptance import (
    INSTITUTION_FINDINGS, diagnostic_status, institution_status, local_postgres_config,
)


class LocalAcceptanceTests(unittest.TestCase):
    def config(self, host="127.0.0.1", **options):
        return {"ENGINE": "django.db.backends.postgresql", "HOST": host, **options}

    def test_loopback_only(self):
        for host in ("localhost", "127.0.0.1", "::1"):
            self.assertTrue(local_postgres_config(self.config(host), {}))
        for host in ("", None, "db.example.test", "192.168.1.2", "/tmp", "127.0.0.1,remote"):
            self.assertFalse(local_postgres_config(self.config(host), {}))

    def test_non_postgres_and_overrides_refused(self):
        self.assertFalse(local_postgres_config(self.config(ENGINE="django.db.backends.sqlite3"), {}))
        self.assertFalse(local_postgres_config(self.config(OPTIONS={"hostaddr": "1.2.3.4"}), {}))
        for key in ("PGHOSTADDR", "PGSERVICE", "PGSERVICEFILE", "PGOPTIONS"):
            self.assertFalse(local_postgres_config(self.config(), {key: "override"}))

    def test_institution_zero_coverage_is_not_pass(self):
        report = dict.fromkeys(INSTITUTION_FINDINGS, 0)
        self.assertEqual(institution_status({**report, "institutions": 0}), "INCOMPLETE")
        self.assertEqual(institution_status({**report, "institutions": 2}), "NO_FINDINGS")

    def test_institution_findings_require_review(self):
        report = {"institutions": 2, **dict.fromkeys(INSTITUTION_FINDINGS, 0)}
        for key in INSTITUTION_FINDINGS:
            self.assertEqual(institution_status({**report, key: 1}), "REVIEW")

    def test_malformed_counts_fail_closed(self):
        report = {"institutions": 2, **dict.fromkeys(INSTITUTION_FINDINGS, 0)}
        for value in (None, True, "0", -1, 0.0):
            self.assertEqual(institution_status({**report, INSTITUTION_FINDINGS[0]: value}), "INCOMPLETE")
        self.assertEqual(institution_status({}), "INCOMPLETE")

    def test_all_checks_required_and_never_release_pass(self):
        checks = {"configuration": "PASS", "schema": "PASS", "teaching": "NO_FINDINGS", "institution": "NO_FINDINGS"}
        self.assertEqual(diagnostic_status(checks), "LOCAL_DIAGNOSTICS_PASS")
        for key in checks:
            self.assertEqual(diagnostic_status({**checks, key: "NOT_RUN"}), "HOLD")
        self.assertEqual(diagnostic_status({}), "HOLD")
