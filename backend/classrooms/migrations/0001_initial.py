import uuid

import classrooms.models
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="Classroom",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("name", models.CharField(max_length=180)),
                ("subject", models.CharField(blank=True, max_length=180)),
                ("class_code", models.CharField(db_index=True, default=classrooms.models.generate_class_code, max_length=12, unique=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("created_by", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="created_classrooms", to=settings.AUTH_USER_MODEL)),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.CreateModel(
            name="ClassMembership",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("role", models.CharField(choices=[("teacher", "Teacher"), ("student", "Student")], max_length=16)),
                ("status", models.CharField(choices=[("active", "Active"), ("pending", "Pending"), ("paused", "Paused")], default="active", max_length=16)),
                ("joined_at", models.DateTimeField(auto_now_add=True)),
                ("classroom", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="memberships", to="classrooms.classroom")),
                ("user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="class_memberships", to=settings.AUTH_USER_MODEL)),
            ],
            options={"ordering": ["joined_at"]},
        ),
        migrations.CreateModel(
            name="Resource",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("name", models.CharField(max_length=255)),
                ("kind", models.CharField(choices=[("pdf", "PDF"), ("pptx", "PowerPoint"), ("image", "Image"), ("link", "Link")], max_length=16)),
                ("visibility", models.CharField(choices=[("class-visible", "Class visible"), ("present-only", "Present only"), ("teacher-private", "Teacher private")], default="class-visible", max_length=24)),
                ("storage_key", models.CharField(blank=True, max_length=500)),
                ("source_url", models.URLField(blank=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("classroom", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="resources", to="classrooms.classroom")),
                ("uploaded_by", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="uploaded_resources", to=settings.AUTH_USER_MODEL)),
            ],
            options={"ordering": ["created_at"]},
        ),
        migrations.AddConstraint(
            model_name="classmembership",
            constraint=models.UniqueConstraint(fields=("classroom", "user"), name="uniq_classroom_user_membership"),
        ),
    ]
