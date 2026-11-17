"""Shared daily PIN claims and board-local handoff; additive only."""
import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("classroom_access", "0003_room_board_pairing"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="InstitutionDailyClassPin",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("local_date", models.DateField()),
                ("verifier", models.CharField(max_length=64)),
                ("generation", models.PositiveIntegerField(default=1)),
                ("issued_at", models.DateTimeField(auto_now_add=True)),
                ("revoked_at", models.DateTimeField(null=True, blank=True)),
                ("institution", models.ForeignKey(
                    to="operations.institution", on_delete=django.db.models.deletion.PROTECT,
                    related_name="shared_classroom_daily_pins",
                )),
                ("issued_by", models.ForeignKey(
                    to=settings.AUTH_USER_MODEL, on_delete=django.db.models.deletion.PROTECT,
                    related_name="issued_shared_classroom_pins",
                )),
            ],
        ),
        migrations.AddConstraint(
            model_name="institutiondailyclasspin",
            constraint=models.UniqueConstraint(
                fields=("institution", "local_date"), name="unique_shared_pin_institution_day",
            ),
        ),
        migrations.CreateModel(
            name="ShiftTeachingState",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("started_at", models.DateTimeField(null=True, blank=True)),
                ("failed_attempts", models.PositiveSmallIntegerField(default=0)),
                ("failed_window_at", models.DateTimeField(null=True, blank=True)),
                ("locked_until", models.DateTimeField(null=True, blank=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("shift", models.OneToOneField(
                    to="classroom_access.classshift", on_delete=django.db.models.deletion.PROTECT,
                    related_name="board_teaching",
                )),
                ("room_session", models.ForeignKey(
                    to="classroom_access.roomdevicesession", null=True, blank=True,
                    on_delete=django.db.models.deletion.PROTECT, related_name="teaching_states",
                )),
                ("lobby_session", models.ForeignKey(
                    to="classroom_access.classlobbysession", null=True, blank=True,
                    on_delete=django.db.models.deletion.PROTECT, related_name="teaching_states",
                )),
                ("current_teacher", models.ForeignKey(
                    to=settings.AUTH_USER_MODEL, null=True, blank=True,
                    on_delete=django.db.models.deletion.PROTECT,
                    related_name="claimed_class_board_sessions",
                )),
            ],
        ),
        migrations.AddConstraint(
            model_name="shiftteachingstate",
            constraint=models.CheckConstraint(
                condition=(
                    models.Q(room_session__isnull=False, lobby_session__isnull=True)
                    | models.Q(room_session__isnull=True, lobby_session__isnull=False)
                ),
                name="shift_teaching_one_board_session",
            ),
        ),
        migrations.CreateModel(
            name="ShiftTeacherPinUse",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("local_date", models.DateField()),
                ("pin_generation", models.PositiveIntegerField()),
                ("used_at", models.DateTimeField(auto_now_add=True)),
                ("shift", models.ForeignKey(
                    to="classroom_access.classshift", on_delete=django.db.models.deletion.PROTECT,
                    related_name="pin_uses",
                )),
                ("classroom", models.ForeignKey(
                    to="classrooms.classroom", on_delete=django.db.models.deletion.PROTECT,
                    related_name="class_board_pin_uses",
                )),
                ("room", models.ForeignKey(
                    to="classroom_access.roomdevice", null=True, blank=True,
                    on_delete=django.db.models.deletion.PROTECT, related_name="class_pin_uses",
                )),
                ("teacher", models.ForeignKey(
                    to=settings.AUTH_USER_MODEL, on_delete=django.db.models.deletion.PROTECT,
                    related_name="class_board_pin_uses",
                )),
            ],
        ),
        migrations.AddConstraint(
            model_name="shiftteacherpinuse",
            constraint=models.UniqueConstraint(
                fields=("shift", "teacher"), name="unique_shift_teacher_pin_use",
            ),
        ),
        migrations.AddConstraint(
            model_name="shiftteacherpinuse",
            constraint=models.UniqueConstraint(
                fields=("room", "classroom", "local_date", "teacher"),
                condition=models.Q(room__isnull=False),
                name="unique_room_class_day_teacher_pin_use",
            ),
        ),
    ]
