from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("teaching", "0004_whiteboard_background"),
    ]

    operations = [
        migrations.AddField(
            model_name="teachingmoment",
            name="strokes_snapshot",
            field=models.JSONField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="teachingmoment",
            name="background_style_snapshot",
            field=models.CharField(blank=True, default="", max_length=16),
        ),
    ]
