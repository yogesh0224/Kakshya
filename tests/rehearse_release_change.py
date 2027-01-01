"""Add a nullable column only to the disposable CI copy, then replay both apps.

The runner calls this after verifying the actual candidate. This deliberately
leaves the extra column in the ephemeral service until GitHub removes it.
"""
import os
from pathlib import Path
import sys

if (os.getenv("GITHUB_ACTIONS") != "true" or os.getenv("KAKSHYA_RECOVERY_REHEARSAL") != "1"
        or os.getenv("POSTGRES_DB") != "kakshya_test" or os.getenv("POSTGRES_HOST") != "127.0.0.1"
        or os.getenv("KAKSHYA_DATABASE_BACKEND") != "postgresql"):
    raise SystemExit("Requires disposable CI PostgreSQL")

root = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(root / "backend"), str(root)]
os.environ["DJANGO_SETTINGS_MODULE"] = "kakshya.settings"
import django
django.setup()

from django.db import connection, migrations, models
from django.db.migrations.executor import MigrationExecutor
from scripts.release_safety import additive_plan

if (connection.vendor != "postgresql" or connection.settings_dict["NAME"] != "kakshya_test"
        or connection.settings_dict["HOST"] != "127.0.0.1"):
    raise SystemExit("Unexpected database target")

state = MigrationExecutor(connection).loader.project_state()
memory = state.apps.get_model("teaching", "ClassMemory")
row = memory.objects.get(title="Recovery lesson")
probe = migrations.Migration("release_rehearsal_only", "teaching")
probe.operations = [migrations.RemoveField(model_name="classmemory", name="title")]
try:
    additive_plan([(probe, False)])
except ValueError:
    print("Rejected synthetic column removal before execution")
else:
    raise RuntimeError("Destructive migration was not rejected")

probe.operations = [migrations.AddField(
    model_name="classmemory", name="ci_optional_note", field=models.TextField(null=True)
)]
additive_plan([(probe, False)])
with connection.schema_editor() as editor:
    upgraded = probe.apply(state, editor)
after = upgraded.apps.get_model("teaching", "ClassMemory").objects.get(pk=row.pk)
if after.ci_optional_note is not None or after.snapshot != row.snapshot:
    raise RuntimeError("Synthetic column addition changed the saved lesson")
print("PASS nullable column addition on a populated lesson table")
