import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("classrooms", "0005_classroom_moderation_state"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="ClassAnnouncement",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("text", models.CharField(max_length=280)),
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True)),
                ("classroom", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name="announcements", to="classrooms.classroom",
                )),
                ("posted_by", models.ForeignKey(
                    on_delete=django.db.models.deletion.PROTECT,
                    related_name="posted_class_announcements", to=settings.AUTH_USER_MODEL,
                )),
            ],
            options={"ordering": ["-created_at", "-id"]},
        ),
    ]
