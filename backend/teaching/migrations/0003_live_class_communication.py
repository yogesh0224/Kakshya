import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("teaching", "0002_capture_idempotency_keys"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="LiveParticipant",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("hand_raised", models.BooleanField(default=False)),
                ("can_speak", models.BooleanField(default=False)),
                ("last_seen_at", models.DateTimeField(auto_now=True)),
                ("session", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="live_participants", to="teaching.teachingsession")),
                ("user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="live_participations", to=settings.AUTH_USER_MODEL)),
            ],
            options={
                "constraints": [models.UniqueConstraint(fields=("session", "user"), name="uniq_live_participant_session_user")],
            },
        ),
        migrations.CreateModel(
            name="LiveComment",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("kind", models.CharField(max_length=12, choices=[("comment", "Comment"), ("question", "Question")], default="comment")),
                ("body", models.CharField(max_length=1000)),
                ("answered_at", models.DateTimeField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("session", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="live_comments", to="teaching.teachingsession")),
                ("author", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="live_comments", to=settings.AUTH_USER_MODEL)),
            ],
            options={
                "ordering": ["created_at"],
                "indexes": [models.Index(fields=["session", "created_at"], name="live_comment_by_session")],
            },
        ),
    ]
