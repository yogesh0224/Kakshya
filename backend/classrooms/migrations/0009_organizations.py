import uuid
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("classrooms", "0008_resource_shared_at"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="Organization",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("name", models.CharField(max_length=180)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("created_by", models.ForeignKey(
                    to=settings.AUTH_USER_MODEL, on_delete=django.db.models.deletion.PROTECT,
                    related_name="created_organizations",
                )),
            ],
            options={"ordering": ["name", "created_at"]},
        ),
        migrations.CreateModel(
            name="OrganizationMembership",
            fields=[
                ("id", models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)),
                ("role", models.CharField(max_length=16, choices=[
                    ("owner", "Owner"), ("coordinator", "Coordinator"),
                    ("teacher", "Teacher"), ("student", "Student"),
                ])),
                ("is_active", models.BooleanField(default=True)),
                ("joined_at", models.DateTimeField(auto_now_add=True)),
                ("organization", models.ForeignKey(
                    to="classrooms.organization", on_delete=django.db.models.deletion.CASCADE,
                    related_name="memberships",
                )),
                ("user", models.ForeignKey(
                    to=settings.AUTH_USER_MODEL, on_delete=django.db.models.deletion.CASCADE,
                    related_name="organization_memberships",
                )),
            ],
            options={"ordering": ["joined_at"]},
        ),
        migrations.AddConstraint(
            model_name="organizationmembership",
            constraint=models.UniqueConstraint(fields=("organization", "user"), name="uniq_org_user_membership"),
        ),
        migrations.AddField(
            model_name="classroom",
            name="organization",
            field=models.ForeignKey(
                to="classrooms.organization", on_delete=django.db.models.deletion.PROTECT,
                null=True, blank=True, related_name="classrooms",
            ),
        ),
    ]
