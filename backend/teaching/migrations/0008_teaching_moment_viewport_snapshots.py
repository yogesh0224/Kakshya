from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("teaching", "0007_one_active_session_per_classroom"),
    ]

    operations = [
        migrations.AddField(
            model_name="teachingmoment",
            name="viewport_snapshots",
            field=models.JSONField(blank=True, null=True),
        ),
    ]
