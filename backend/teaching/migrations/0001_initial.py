import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("classrooms", "0001_initial"),
    ]

    operations = [
        migrations.CreateModel(
            name="TeachingSession",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("mode", models.CharField(choices=[("classroom", "In classroom"), ("online", "Online"), ("hybrid", "Hybrid")], max_length=16)),
                ("status", models.CharField(choices=[("active", "Active"), ("ended", "Ended")], default="active", max_length=16)),
                ("current_stage", models.JSONField(blank=True, default=dict)),
                ("revision", models.PositiveBigIntegerField(default=0)),
                ("started_at", models.DateTimeField(auto_now_add=True)),
                ("ended_at", models.DateTimeField(blank=True, null=True)),
                ("classroom", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="teaching_sessions", to="classrooms.classroom")),
                ("started_by", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="teaching_sessions_started", to=settings.AUTH_USER_MODEL)),
            ],
            options={"ordering": ["-started_at"]},
        ),
        migrations.CreateModel(
            name="WhiteboardSheet",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("name", models.CharField(max_length=120)),
                ("position", models.PositiveIntegerField()),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("session", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="whiteboards", to="teaching.teachingsession")),
            ],
            options={"ordering": ["position"]},
        ),
        migrations.CreateModel(
            name="TeachingMoment",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("sequence", models.PositiveIntegerField()),
                ("kind", models.CharField(choices=[("resource", "Resource"), ("whiteboard", "Whiteboard")], max_length=16)),
                ("resource_position", models.PositiveIntegerField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("resource", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="teaching_moments", to="classrooms.resource")),
                ("session", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="moments", to="teaching.teachingsession")),
                ("whiteboard", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="teaching_moments", to="teaching.whiteboardsheet")),
            ],
            options={"ordering": ["sequence"]},
        ),
        migrations.CreateModel(
            name="AnnotationDocument",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("target_kind", models.CharField(choices=[("resource", "Resource"), ("whiteboard", "Whiteboard")], max_length=16)),
                ("target_key", models.CharField(max_length=255)),
                ("resource_position", models.PositiveIntegerField(blank=True, null=True)),
                ("strokes", models.JSONField(blank=True, default=list)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("resource", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="annotation_documents", to="classrooms.resource")),
                ("session", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="annotation_documents", to="teaching.teachingsession")),
                ("whiteboard", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="annotation_documents", to="teaching.whiteboardsheet")),
            ],
        ),
        migrations.CreateModel(
            name="ClassMemory",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("title", models.CharField(max_length=255)),
                ("snapshot", models.JSONField()),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("classroom", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="class_memories", to="classrooms.classroom")),
                ("committed_by", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="committed_class_memories", to=settings.AUTH_USER_MODEL)),
                ("session", models.OneToOneField(on_delete=django.db.models.deletion.PROTECT, related_name="class_memory", to="teaching.teachingsession")),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.AddConstraint(
            model_name="whiteboardsheet",
            constraint=models.UniqueConstraint(fields=("session", "position"), name="uniq_whiteboard_position_per_session"),
        ),
        migrations.AddConstraint(
            model_name="teachingmoment",
            constraint=models.UniqueConstraint(fields=("session", "sequence"), name="uniq_teaching_moment_sequence"),
        ),
        migrations.AddConstraint(
            model_name="annotationdocument",
            constraint=models.UniqueConstraint(fields=("session", "target_key"), name="uniq_annotation_target_per_session"),
        ),
    ]
