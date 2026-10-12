"""Evolve the original camera-free classroom tables without losing local data.

PR #65 created teaching_liveparticipantstate and teaching_livecomment under the
migration name 0003_live_classroom_communication. A later branch used a different
0003 name and attempted to create teaching_livecomment again. This forward
migration retains the original 0003 and upgrades the existing tables in place.
"""

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("teaching", "0003_live_classroom_communication"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.RenameModel(
            old_name="LiveParticipantState",
            new_name="LiveParticipant",
        ),
        migrations.RenameField(
            model_name="liveparticipant",
            old_name="speaking_allowed",
            new_name="can_speak",
        ),
        migrations.RenameField(
            model_name="livecomment",
            old_name="resolved_at",
            new_name="answered_at",
        ),
        migrations.AlterField(
            model_name="liveparticipant",
            name="role",
            field=models.CharField(
                choices=[("teacher", "Teacher"), ("student", "Student")],
                default="student",
                max_length=16,
            ),
        ),
        migrations.AlterField(
            model_name="liveparticipant",
            name="user",
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.CASCADE,
                related_name="live_participations",
                to=settings.AUTH_USER_MODEL,
            ),
        ),
        migrations.RemoveConstraint(
            model_name="liveparticipant",
            name="uniq_live_participant_per_session",
        ),
        migrations.AddConstraint(
            model_name="liveparticipant",
            constraint=models.UniqueConstraint(
                fields=("session", "user"),
                name="uniq_live_participant_session_user",
            ),
        ),
        migrations.AlterModelOptions(
            name="liveparticipant",
            options={},
        ),
        migrations.AddIndex(
            model_name="livecomment",
            index=models.Index(
                fields=["session", "created_at"],
                name="live_comment_by_session",
            ),
        ),
    ]
