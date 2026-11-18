import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("operations", "0004_institution_invitations"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="InstitutionAccessRequest",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4,
                                       editable=False, serialize=False)),
                ("institution_name", models.CharField(max_length=180)),
                ("contact_email", models.EmailField(max_length=254)),
                ("requested_teacher_seats", models.PositiveIntegerField(default=1)),
                ("message", models.TextField(blank=True)),
                ("status", models.CharField(max_length=16, default="pending", choices=[
                    ("pending", "Pending review"),
                    ("approved", "Approved"),
                    ("declined", "Declined"),
                ])),
                ("review_note", models.CharField(max_length=500, blank=True)),
                ("reviewed_at", models.DateTimeField(null=True, blank=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("institution", models.ForeignKey(
                    to="operations.institution", on_delete=django.db.models.deletion.PROTECT,
                    null=True, blank=True, related_name="onboarding_requests",
                )),
                ("requester", models.ForeignKey(
                    to=settings.AUTH_USER_MODEL, on_delete=django.db.models.deletion.PROTECT,
                    related_name="institution_access_requests",
                )),
                ("reviewed_by", models.ForeignKey(
                    to=settings.AUTH_USER_MODEL, on_delete=django.db.models.deletion.SET_NULL,
                    null=True, blank=True, related_name="reviewed_institution_access_requests",
                )),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.AddConstraint(
            model_name="institutionaccessrequest",
            constraint=models.UniqueConstraint(
                fields=("requester",),
                condition=models.Q(status="pending"),
                name="uniq_pending_institution_access_per_user",
            ),
        ),
    ]
