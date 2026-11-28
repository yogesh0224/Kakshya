"""Read-only preflight; no database creation, no credentials printed."""
import os
import sys
from pathlib import Path

if __name__ == "__main__":
    if os.environ.get("DJANGO_SETTINGS_MODULE") != "kakshya.settings_local_test":
        raise SystemExit("Explicit disposable test settings required.")
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))
    import django
    django.setup()
    from kakshya.local_test_runner import verify_disposable_target
    print("PASS: local PostgreSQL target; unused disposable DB:", verify_disposable_target())
