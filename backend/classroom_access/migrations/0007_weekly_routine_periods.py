"""Add repeating teaching periods inside a continuous weekly classroom shift.

Branch-only migration. Do not apply against persistent or deployed PostgreSQL
until reviewed, backed up, and explicitly approved by the repository owner.
"""
import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("classroom_access", "0006_weekly_routines"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="WeeklyRoutinePeriod",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("subject", models.CharField(max_length=180)),
                ("weekdays", models.JSONField(default=list)),
                ("start_time", models.TimeField()),
                ("end_time", models.TimeField()),
                ("position", models.PositiveSmallIntegerField()),
                ("routine", models.ForeignKey(
                    to="classroom_access.weeklyroutine",
                    on_delete=django.db.models.deletion.PROTECT,
                    related_name="period_templates",
                )),
                ("teacher", models.ForeignKey(
                    to=settings.AUTH_USER_MODEL,
                    on_delete=django.db.models.deletion.PROTECT,
                    related_name="weekly_shift_periods",
                )),
            ],
            options={"ordering": ["start_time", "position"]},
        ),
        migrations.AddConstraint(
            model_name="weeklyroutineperiod",
            constraint=models.UniqueConstraint(
                fields=("routine", "position"),
                name="unique_weekly_shift_period_position",
            ),
        ),
    ]
