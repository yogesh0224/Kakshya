"""Source-only checks; real backend image smoke is a separate Docker build."""
from pathlib import Path
import unittest

from scripts.docker_backend_verify import build_command

ROOT = Path(__file__).resolve().parents[1]


class BackendPackageTests(unittest.TestCase):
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
        text = (ROOT / "docker/backend-entrypoint.sh").read_text()
        self.assertLess(text.index("manage.py keop_deployment_config"), text.index("exec python -m gunicorn"))
        self.assertNotIn("runserver", text)
        self.assertNotIn("manage.py migrate", text)

    def test_production_settings_opt_in_and_private_media(self):
        text = (ROOT / "backend/kakshya/settings_production.py").read_text()
        self.assertIn('SECURE_REDIRECT_EXEMPT = [r"^healthz$"]', text)
        self.assertNotIn("MEDIA_ROOT", text)
        self.assertNotIn("whitenoise", (ROOT / "backend/kakshya/settings.py").read_text().lower())
        self.assertIn("django.db.backends.dummy", (ROOT / "backend/kakshya/settings_static_build.py").read_text())

    def test_dependencies_separate_from_local(self):
        prod = (ROOT / "backend/requirements-production.txt").read_text()
        local = (ROOT / "backend/requirements.txt").read_text()
        self.assertIn("-r requirements.txt", prod)
        self.assertIn("gunicorn==", prod)
        self.assertIn("whitenoise==", prod)
        self.assertNotIn("gunicorn", local)
        self.assertNotIn("whitenoise", local)
