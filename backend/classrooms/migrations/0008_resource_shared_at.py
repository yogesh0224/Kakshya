from django.db import migrations, models
from django.db.models import F


def backfill_existing_shares(apps, schema_editor):
    Resource = apps.get_model("classrooms", "Resource")
    Resource.objects.filter(visibility="class-visible").update(
        shared_at=F("created_at"),
    )


class Migration(migrations.Migration):
    dependencies = [
        ("classrooms", "0007_notification_reads"),
    ]

    operations = [
        migrations.AddField(
            model_name="resource",
            name="shared_at",
            field=models.DateTimeField(
                blank=True, db_index=True, editable=False, null=True,
            ),
        ),
        migrations.RunPython(
            backfill_existing_shares, migrations.RunPython.noop,
        ),
    ]
