"""Isolated class-only lobby and one-use first-teacher shift QR challenges."""
import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("classroom_access", "0001_initial"),
    ]

    operations = [
        migrations.CreateModel(
            name="ClassLobbySession",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("token_digest", models.CharField(db_index=True, max_length=64, unique=True)),
                ("account_generation", models.PositiveIntegerField()),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("expires_at", models.DateTimeField()),
                ("revoked_at", models.DateTimeField(blank=True, null=True)),
                ("class_account", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="lobby_sessions", to="classroom_access.classaccount")),
            ],
        ),
        migrations.CreateModel(
            name="ShiftActivationChallenge",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("token_digest", models.CharField(db_index=True, max_length=64, unique=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("expires_at", models.DateTimeField()),
                ("consumed_at", models.DateTimeField(blank=True, null=True)),
                ("approved_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="approved_class_shift_challenges", to=settings.AUTH_USER_MODEL)),
                ("lobby_session", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="shift_activation_challenges", to="classroom_access.classlobbysession")),
                ("shift", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="activation_challenges", to="classroom_access.classshift")),
            ],
        ),
    ]
