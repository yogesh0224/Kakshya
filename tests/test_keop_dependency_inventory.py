"""Pure package parity tests; no install, network, Django or database."""
from pathlib import Path
import runpy
from types import SimpleNamespace
import unittest

ROOT = Path(__file__).resolve().parents[1]
MODULE = runpy.run_path(str(ROOT / "docker/dependency_inventory.py"))
parse = MODULE["parse_lock"]
compare = MODULE["compare"]
installed = MODULE["installed_packages"]


class DependencyInventoryTests(unittest.TestCase):
    def test_normalization_and_exact_versions(self):
        self.assertEqual(parse("# comment\nDjango_Cors.Headers==4.9.0\npython-dateutil==2.9.0.post0"),
                         {"django-cors-headers": "4.9.0", "python-dateutil": "2.9.0.post0"})

    def test_invalid_and_duplicate_pins(self):
        for value in ("", "django>=5", "django==5.*", "-r other.txt",
                      "Django==5\ndjango==5", "pip==25", "a==1; python_version>'3'"):
            with self.assertRaises(ValueError):
                parse(value)

    def test_exact_match_with_bootstrap(self):
        result = compare({"django": "5"}, {"django": "5", "pip": "26.3"})
        self.assertEqual(result["status"], "PASS_LOCK_PARITY_ONLY")
        self.assertEqual(result["bootstrap_packages"], {"pip": "26.3"})
        self.assertTrue(result["pip_version_matches"])
        self.assertEqual(result["release_status"], "HOLD")

    def test_drift_missing_and_unexpected_all_fail(self):
        result = compare({"django": "5", "redis": "6"},
                         {"django": "6", "unexpected": "1"})
        self.assertEqual(result["status"], "HOLD")
        self.assertEqual(result["missing"], ["redis"])
        self.assertEqual(result["unexpected"], ["unexpected"])
        self.assertEqual(result["version_mismatches"], ["django"])

    def test_duplicate_installed_metadata_rejected(self):
        with self.assertRaises(ValueError):
            installed([SimpleNamespace(metadata={"Name": "X_Y"}, version="1"),
                       SimpleNamespace(metadata={"Name": "x-y"}, version="1")])

    def test_lock_matches_observed_count_and_direct_dependencies(self):
        pins = parse((ROOT / "backend/requirements-production.lock.txt").read_text())
        self.assertEqual(len(pins), 27)
        self.assertTrue({"google-auth", "cryptography", "cffi", "pyasn1",
                         "pyasn1-modules", "pycparser"} <= pins.keys())
        self.assertTrue({"django", "djangorestframework", "django-cors-headers", "psycopg",
                         "psycopg-binary", "python-dotenv", "django-storages", "boto3",
                         "pypdf", "redis", "gunicorn", "whitenoise"} <= pins.keys())
        self.assertEqual(pins["psycopg"], pins["psycopg-binary"])

    def test_images_use_digest_and_lock_before_smoke(self):
        backend = (ROOT / "docker/backend.Dockerfile").read_text()
        verify = (ROOT / "docker/verify.Dockerfile").read_text()
        self.assertRegex(backend, r"FROM python:3\.12-slim-bookworm@sha256:[0-9a-f]{64}")
        self.assertRegex(verify, r"FROM node:20-bookworm@sha256:[0-9a-f]{64}")
        self.assertRegex(verify, r"FROM python:3\.12-bookworm@sha256:[0-9a-f]{64}")
        self.assertIn("-c requirements-production.lock.txt", backend)
        self.assertIn("--only-binary=:all:", backend)
        self.assertLess(backend.index("RUN --network=none python /app/dependency_inventory.py"),
                        backend.index("python /app/backend_smoke.py"))

    def test_old_or_missing_pip_blocks_parity(self):
        for packages in ({"django": "5"}, {"django": "5", "pip": "25.0.1"}):
            report = compare({"django": "5"}, packages)
            self.assertEqual(report["status"], "HOLD")
            self.assertFalse(report["pip_version_matches"])

    def test_pip_upgrade_precedes_application_install_and_scanner_uses_it(self):
        dockerfile = (ROOT / "docker/backend.Dockerfile").read_text()
        scanner = (ROOT / "docker/dependency_inventory.py").read_text()
        self.assertLess(dockerfile.index("--upgrade pip==26.3"),
                        dockerfile.index("-r requirements-production.txt -c"))
        self.assertIn("EnvBuilder(with_pip=False)", scanner)
        self.assertIn('"--python", python, "install"', scanner)
        self.assertIn('f"pip=={REQUIRED_PIP}"', scanner)
