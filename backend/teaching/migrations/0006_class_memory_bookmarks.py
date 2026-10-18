import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("teaching", "0005_teaching_moment_snapshots"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="ClassMemoryBookmark",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("moment_index", models.PositiveIntegerField()),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("memory", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name="teacher_bookmarks",
                    to="teaching.classmemory",
                )),
                ("teacher", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name="class_memory_bookmarks",
                    to=settings.AUTH_USER_MODEL,
                )),
            ],
            options={
                "ordering": ["moment_index"],
                "constraints": [
                    models.UniqueConstraint(
                        fields=("memory", "teacher", "moment_index"),
                        name="uniq_teacher_memory_bookmark",
                    ),
                ],
            },
        ),
    ]
