from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("teaching", "0002_capture_idempotency_keys"),
    ]

    operations = [
        migrations.AddField(
            model_name="annotationdocument",
            name="revision",
            field=models.PositiveBigIntegerField(default=0),
        ),
    ]
