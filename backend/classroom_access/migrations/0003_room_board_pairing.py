"""Add room/device pairing without altering existing class or teaching records."""
import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("classroom_access", "0002_class_lobby_shift_activation"),
        ("operations", "0004_institution_invitations"),
        ("classrooms", "0010_resourceasset_rendered_pdf"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="RoomDevice",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("name", models.CharField(max_length=80)),
                ("enabled", models.BooleanField(default=True)),
                ("generation", models.PositiveIntegerField(default=1)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("paired_at", models.DateTimeField(null=True, blank=True)),
                ("institution", models.ForeignKey(
                    to="operations.institution", on_delete=django.db.models.deletion.PROTECT,
                    related_name="room_devices",
                )),
                ("classrooms", models.ManyToManyField(
                    to="classrooms.classroom", related_name="room_devices", blank=True,
                )),
            ],
            options={"ordering": ["name"]},
        ),
        migrations.AddConstraint(
            model_name="roomdevice",
            constraint=models.UniqueConstraint(
                fields=("institution", "name"), name="unique_room_device_institution_name",
            ),
        ),
        migrations.CreateModel(
            name="RoomPairingCode",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("code_digest", models.CharField(max_length=64, unique=True, db_index=True)),
                ("generation", models.PositiveIntegerField()),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("expires_at", models.DateTimeField()),
                ("consumed_at", models.DateTimeField(null=True, blank=True)),
                ("room", models.ForeignKey(
                    to="classroom_access.roomdevice", on_delete=django.db.models.deletion.PROTECT,
                    related_name="pairing_codes",
                )),
                ("issued_by", models.ForeignKey(
                    to=settings.AUTH_USER_MODEL, on_delete=django.db.models.deletion.PROTECT,
                    related_name="issued_room_pairing_codes",
                )),
            ],
        ),
        migrations.CreateModel(
            name="RoomDeviceSession",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("token_digest", models.CharField(max_length=64, unique=True, db_index=True)),
                ("device_generation", models.PositiveIntegerField()),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("expires_at", models.DateTimeField()),
                ("revoked_at", models.DateTimeField(null=True, blank=True)),
                ("room", models.ForeignKey(
                    to="classroom_access.roomdevice", on_delete=django.db.models.deletion.PROTECT,
                    related_name="device_sessions",
                )),
            ],
        ),
        migrations.AlterField(
            model_name="shiftactivationchallenge",
            name="lobby_session",
            field=models.ForeignKey(
                to="classroom_access.classlobbysession", null=True, blank=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="shift_activation_challenges",
            ),
        ),
        migrations.AddField(
            model_name="shiftactivationchallenge",
            name="room_session",
            field=models.ForeignKey(
                to="classroom_access.roomdevicesession", null=True, blank=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name="shift_activation_challenges",
            ),
        ),
        migrations.AddConstraint(
            model_name="shiftactivationchallenge",
            constraint=models.CheckConstraint(
                condition=(
                    models.Q(lobby_session__isnull=False, room_session__isnull=True)
                    | models.Q(lobby_session__isnull=True, room_session__isnull=False)
                ),
                name="shift_qr_exactly_one_board_session",
            ),
        ),
    ]
