import uuid
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models
import operations.models


class Migration(migrations.Migration):
    dependencies = [
        ("operations", "0003_institution_roles"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="InstitutionInvitation",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("role", models.CharField(max_length=16, choices=[
                    ("coordinator", "Coordinator"), ("teacher", "Teacher"), ("student", "Student"),
                ])),
                ("status", models.CharField(max_length=16, default="pending", choices=[
                    ("pending", "Pending"), ("accepted", "Accepted"), ("declined", "Declined"),
                ])),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("expires_at", models.DateTimeField(default=operations.models.institution_invite_expires_at)),
                ("responded_at", models.DateTimeField(null=True, blank=True)),
                ("institution", models.ForeignKey(
                    to="operations.institution", related_name="invitations",
                    on_delete=django.db.models.deletion.CASCADE,
                )),
                ("user", models.ForeignKey(
                    to=settings.AUTH_USER_MODEL, related_name="institution_invitations",
                    on_delete=django.db.models.deletion.CASCADE,
                )),
                ("invited_by", models.ForeignKey(
                    to=settings.AUTH_USER_MODEL, related_name="issued_institution_invitations",
                    on_delete=django.db.models.deletion.PROTECT,
                )),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.AddConstraint(
            model_name="institutioninvitation",
            constraint=models.UniqueConstraint(
                fields=("institution", "user"), name="uniq_org_existing_user_invitation",
            ),
        ),
    ]
