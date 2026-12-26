"""Source-only checks; real backend image smoke is a separate Docker build."""
from pathlib import Path
import os
import runpy
import subprocess
import sys
import unittest
from unittest.mock import patch

from scripts.docker_backend_verify import build_command

ROOT = Path(__file__).resolve().parents[1]


class BackendPackageTests(unittest.TestCase):
    def setUp(self):
        # Exercise the Linux entrypoint on Windows and Linux without changing
        # the test runner's real umask or filesystem.
        for mocked in (
            patch("os.geteuid", return_value=10001, create=True),
            patch("os.umask"),
            patch("os.path.lexists", return_value=False),
        ):
            mocked.start()
            self.addCleanup(mocked.stop)

    def test_archive_command_is_build_only(self):
        sha = "a" * 40
        args = build_command(sha)
        self.assertEqual(args[:2], ["docker", "build"])
        self.assertEqual(args[-1], "-")
        self.assertIn(f"CANDIDATE_SHA={sha}", args)
        self.assertIn("kakshya-backend-candidate:" + sha[:12], args)
        for option in ("--env-file", "--volume", "--push"):
            self.assertNotIn(option, args)

    def test_invalid_commit_ref_rejected(self):
        for value in ("main", "abc", "A" * 40):
            with self.assertRaises(ValueError):
                build_command(value)

    def test_image_uses_offline_steps_and_nonroot(self):
        text = (ROOT / "docker/backend.Dockerfile").read_text()
        self.assertNotIn("COPY . .", text)
        self.assertIn("RUN --network=none DJANGO_DEBUG=0", text)
        self.assertIn("USER 10001:10001", text)
        self.assertIn("python /app/backend_smoke.py", text)
        self.assertNotIn("manage.py migrate", text)

    def test_runtime_gate_precedes_exec(self):
        entrypoint = runpy.run_path(str(ROOT / "docker/backend_entrypoint.py"))["main"]
        events = []
        with patch.dict(os.environ, {"DJANGO_SETTINGS_MODULE": "wrong", "PORT": "8123", "GUNICORN_CMD_ARGS": "--workers 99", "FORWARDED_ALLOW_IPS": "*"}, clear=True), \
                patch("subprocess.run", side_effect=lambda *a, **kw: events.append(("gate", a, kw))), \
                patch("os.chdir"), \
                patch("os.execv", side_effect=lambda *a: events.append(("exec", a))):
            entrypoint()
            self.assertEqual(os.environ["DJANGO_SETTINGS_MODULE"], "kakshya.settings_production")
            self.assertNotIn("GUNICORN_CMD_ARGS", os.environ)
            self.assertNotIn("FORWARDED_ALLOW_IPS", os.environ)
            os.umask.assert_called_once_with(0o077)
        self.assertEqual([event[0] for event in events], ["gate", "exec"])
        self.assertEqual(events[0][1][0], [sys.executable, "manage.py", "keop_deployment_config"])
        self.assertEqual(events[0][2], {"cwd": "/app", "check": True})
        self.assertIn("0.0.0.0:8123", events[1][1][1])

    def test_failed_configuration_never_executes_server(self):
        entrypoint = runpy.run_path(str(ROOT / "docker/backend_entrypoint.py"))["main"]
        with patch.dict(os.environ, {"PORT": "8000"}, clear=True), \
                patch("subprocess.run", side_effect=subprocess.CalledProcessError(1, "gate")), \
                patch("os.chdir"), patch("os.execv") as launch:
            with self.assertRaises(subprocess.CalledProcessError):
                entrypoint()
            launch.assert_not_called()

    def test_invalid_port_never_runs_gate_or_server(self):
        entrypoint = runpy.run_path(str(ROOT / "docker/backend_entrypoint.py"))["main"]
        for value in ("-1", "0", "65536", "invalid", "8000;exit", "１２３"):
            with patch.dict(os.environ, {"PORT": value}, clear=True), \
                    patch("subprocess.run") as gate, patch("os.execv") as launch:
                with self.assertRaises(SystemExit):
                    entrypoint()
                gate.assert_not_called()
                launch.assert_not_called()

    def test_image_and_smoke_use_same_python_entrypoint(self):
        dockerfile = (ROOT / "docker/backend.Dockerfile").read_text()
        smoke = (ROOT / "docker/backend_smoke.py").read_text()
        self.assertIn('ENTRYPOINT ["python", "/app/backend_entrypoint.py"]', dockerfile)
        self.assertIn('[sys.executable, "/app/backend_entrypoint.py"]', smoke)
        self.assertNotIn("backend-entrypoint.sh", dockerfile)
        self.assertNotIn("backend-entrypoint.sh", smoke)

    def test_production_settings_opt_in_and_private_media(self):
        text = (ROOT / "backend/kakshya/settings_production.py").read_text()
        self.assertIn('SECURE_REDIRECT_EXEMPT = [r"^healthz$"]', text)
        self.assertIn("validate_private_media_path(MEDIA_ROOT, STATIC_ROOT)", text)
        self.assertNotIn("whitenoise", (ROOT / "backend/kakshya/settings.py").read_text().lower())
        self.assertIn("django.db.backends.dummy", (ROOT / "backend/kakshya/settings_static_build.py").read_text())

    def test_entrypoint_refuses_root_and_baked_environment(self):
        entrypoint = runpy.run_path(str(ROOT / "docker/backend_entrypoint.py"))["main"]
        with patch("subprocess.run") as gate, patch("os.execv") as launch:
            with patch("os.geteuid", return_value=0, create=True):
                with self.assertRaises(SystemExit):
                    entrypoint()
            with patch("os.path.lexists", return_value=True):
                with self.assertRaises(SystemExit):
                    entrypoint()
            gate.assert_not_called()
            launch.assert_not_called()

    def test_container_context_is_allowlisted_and_dev_database_is_loopback_only(self):
        context = (ROOT / "docker/backend.Dockerfile.dockerignore").read_text().splitlines()
        self.assertEqual(next(line for line in context if not line.startswith("#")), "**")
        self.assertIn("!backend/manage.py", context)
        self.assertNotIn("!backend/**", context)
        self.assertIn('127.0.0.1:5432:5432', (ROOT / "compose.yml").read_text())
        self.assertIn("umask = 0o077", (ROOT / "docker/gunicorn.conf.py").read_text())

    def test_dependencies_separate_from_local(self):
        prod = (ROOT / "backend/requirements-production.txt").read_text()
        local = (ROOT / "backend/requirements.txt").read_text()
        self.assertIn("-r requirements.txt", prod)
        self.assertIn("gunicorn==", prod)
        self.assertIn("whitenoise==", prod)
        self.assertNotIn("gunicorn", local)
        self.assertNotIn("whitenoise", local)
