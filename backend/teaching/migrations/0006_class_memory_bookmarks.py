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
                ("label", models.CharField(max_length=120)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("created_by", models.ForeignKey(
                    on_delete=django.db.models.deletion.PROTECT,
                    related_name="class_memory_bookmarks",
                    to=settings.AUTH_USER_MODEL,
                )),
                ("memory", models.ForeignKey(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name="teacher_bookmarks",
                    to="teaching.classmemory",
                )),
            ],
            options={
                "ordering": ["moment_index", "created_at"],
                "constraints": [
                    models.UniqueConstraint(
                        fields=("memory", "moment_index"),
                        name="uniq_memory_bookmark_moment",
                    ),
                ],
            },
        ),
    ]
