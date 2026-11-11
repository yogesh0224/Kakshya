"""Recurring classroom routines and per-date exceptions.

Development branch only. Apply only to a disposable local test database until
the user's explicit approval for persistent database migration and deployment.
"""
import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("classroom_access", "0005_pin_use_per_board_shift"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="WeeklyRoutine",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("subject", models.CharField(max_length=180, blank=True)),
                ("label", models.CharField(max_length=80)),
                ("weekdays", models.JSONField(default=list)),
                ("start_time", models.TimeField()),
                ("end_time", models.TimeField()),
                ("effective_from", models.DateField()),
                ("effective_until", models.DateField(null=True, blank=True)),
                ("auto_prepare", models.BooleanField(default=True)),
                ("enabled", models.BooleanField(default=True)),
                ("revision", models.PositiveBigIntegerField(default=0)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("classroom", models.ForeignKey(
                    to="classrooms.classroom", on_delete=django.db.models.deletion.PROTECT,
                    related_name="weekly_routines",
                )),
                ("room", models.ForeignKey(
                    to="classroom_access.roomdevice", on_delete=django.db.models.deletion.PROTECT,
                    related_name="weekly_routines",
                )),
                ("teacher", models.ForeignKey(
                    to=settings.AUTH_USER_MODEL, null=True, blank=True,
                    on_delete=django.db.models.deletion.PROTECT,
                    related_name="weekly_classroom_routines",
                )),
                ("created_by", models.ForeignKey(
                    to=settings.AUTH_USER_MODEL, on_delete=django.db.models.deletion.PROTECT,
                    related_name="created_weekly_classroom_routines",
                )),
            ],
            options={"ordering": ["start_time", "label", "id"]},
        ),
        migrations.CreateModel(
            name="WeeklyRoutineSkip",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("local_date", models.DateField()),
                ("reason", models.CharField(max_length=180, default="No class")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("routine", models.ForeignKey(
                    to="classroom_access.weeklyroutine",
                    on_delete=django.db.models.deletion.PROTECT, related_name="skipped_dates",
                )),
                ("created_by", models.ForeignKey(
                    to=settings.AUTH_USER_MODEL, on_delete=django.db.models.deletion.PROTECT,
                    related_name="weekly_classroom_skips",
                )),
            ],
        ),
        migrations.AddConstraint(
            model_name="weeklyroutineskip",
            constraint=models.UniqueConstraint(
                fields=("routine", "local_date"), name="unique_routine_skip_date",
            ),
        ),
        migrations.AddField(
            model_name="classshift",
            name="weekly_routine",
            field=models.ForeignKey(
                to="classroom_access.weeklyroutine", null=True, blank=True,
                on_delete=django.db.models.deletion.PROTECT, related_name="dated_shifts",
            ),
        ),
        migrations.AddConstraint(
            model_name="classshift",
            constraint=models.UniqueConstraint(
                fields=("weekly_routine", "local_date"),
                condition=models.Q(weekly_routine__isnull=False),
                name="unique_weekly_routine_shift_day",
            ),
        ),
    ]
