"""Allow one daily PIN claim per shift/board, not once per whole class/day.

This migration is committed to the *development branch only*. Do not apply it
to the deployed/persistent Kakshya database until an approved release window.
"""
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("classroom_access", "0004_shared_pin_shift_teaching"),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name="shiftteacherpinuse",
            name="unique_room_class_day_teacher_pin_use",
        ),
        migrations.RemoveConstraint(
            model_name="shiftteacherpinuse",
            name="unique_shift_teacher_pin_use",
        ),
        migrations.AddConstraint(
            model_name="shiftteacherpinuse",
            constraint=models.UniqueConstraint(
                fields=("shift", "room", "teacher"),
                condition=models.Q(room__isnull=False),
                name="unique_room_shift_teacher_pin_use",
            ),
        ),
        migrations.AddConstraint(
            model_name="shiftteacherpinuse",
            constraint=models.UniqueConstraint(
                fields=("shift", "teacher"),
                condition=models.Q(room__isnull=True),
                name="unique_legacy_shift_teacher_pin_use",
            ),
        ),
    ]
