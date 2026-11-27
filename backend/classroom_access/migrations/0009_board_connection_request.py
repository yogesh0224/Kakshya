import uuid
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion

class Migration(migrations.Migration):
    dependencies = [
        ("classroom_access", "0008_weekly_day_overrides"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]
    operations = [
        migrations.CreateModel(
            name="BoardConnectionRequest",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("code_digest", models.CharField(max_length=64, unique=True)),
                ("device_digest", models.CharField(max_length=64, unique=True)),
                ("expires_at", models.DateTimeField(db_index=True)),
                ("room_generation", models.PositiveIntegerField(null=True, blank=True)),
                ("room_name", models.CharField(max_length=80, blank=True)),
                ("consumed_at", models.DateTimeField(null=True, blank=True)),
                ("room", models.ForeignKey(to="classroom_access.roomdevice", null=True, blank=True, on_delete=django.db.models.deletion.CASCADE)),
                ("approved_by", models.ForeignKey(to=settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=django.db.models.deletion.CASCADE)),
            ],
        ),
    ]
