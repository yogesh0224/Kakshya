"""A single dated timetable change never changes the recurring weekly rule.

Development branch only: review before applying migration to any persistent DB.
"""
import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("classroom_access", "0007_weekly_routine_periods"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]
    operations = [
        migrations.CreateModel(
            name="WeeklyRoutineDayOverride",
            fields=[
                ("id", models.UUIDField(
                    primary_key=True, default=uuid.uuid4, editable=False, serialize=False,
                )),
                ("local_date", models.DateField()),
                ("label", models.CharField(max_length=80)),
                ("start_time", models.TimeField()),
                ("end_time", models.TimeField()),
                ("periods", models.JSONField(default=list)),
                ("reason", models.CharField(max_length=180, blank=True)),
                ("revision", models.PositiveBigIntegerField(default=0)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("routine", models.ForeignKey(
                    to="classroom_access.weeklyroutine",
                    related_name="day_overrides",
                    on_delete=django.db.models.deletion.PROTECT,
                )),
                ("created_by", models.ForeignKey(
                    to=settings.AUTH_USER_MODEL,
                    related_name="created_weekly_day_overrides",
                    on_delete=django.db.models.deletion.PROTECT,
                )),
            ],
            options={"ordering": ["local_date"]},
        ),
        migrations.AddConstraint(
            model_name="weeklyroutinedayoverride",
            constraint=models.UniqueConstraint(
                fields=("routine", "local_date"), name="unique_weekly_day_override",
            ),
        ),
    ]
