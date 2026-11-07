"""Additive institution classroom access foundation; no legacy data touched."""
import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ("classrooms", "0010_resourceasset_rendered_pdf"),
        ("operations", "0004_institution_invitations"),
        ("teaching", "0007_one_active_session_per_classroom"),
    ]

    operations = [
        migrations.CreateModel(
            name="ClassAccount",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("login_name", models.CharField(db_index=True, max_length=80, unique=True)),
                ("password_hash", models.CharField(max_length=255)),
                ("enabled", models.BooleanField(default=True)),
                ("generation", models.PositiveIntegerField(default=1)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("rotated_at", models.DateTimeField(blank=True, null=True)),
                ("classroom", models.OneToOneField(on_delete=django.db.models.deletion.PROTECT, related_name="class_account", to="classrooms.classroom")),
            ],
        ),
        migrations.CreateModel(
            name="ClassShift",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("local_date", models.DateField()),
                ("timezone_name", models.CharField(default="Asia/Kathmandu", max_length=64)),
                ("label", models.CharField(max_length=80)),
                ("opens_at", models.DateTimeField()),
                ("closes_at", models.DateTimeField()),
                ("status", models.CharField(choices=[
                    ("planned", "Planned"), ("active", "Active"),
                    ("closing", "Closing"), ("closed", "Closed"),
                    ("cancelled", "Cancelled"), ("recovery", "Recovery required"),
                ], default="planned", max_length=16)),
                ("activated_at", models.DateTimeField(blank=True, null=True)),
                ("revision", models.PositiveBigIntegerField(default=0)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("activated_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="activated_class_shifts", to=settings.AUTH_USER_MODEL)),
                ("classroom", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="class_access_shifts", to="classrooms.classroom")),
            ],
            options={"ordering": ["opens_at", "label"]},
        ),
        migrations.CreateModel(
            name="TeachingPeriod",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("position", models.PositiveSmallIntegerField()),
                ("subject", models.CharField(max_length=180)),
                ("scheduled_start_at", models.DateTimeField()),
                ("scheduled_end_at", models.DateTimeField()),
                ("effective_start_at", models.DateTimeField()),
                ("effective_end_at", models.DateTimeField()),
                ("status", models.CharField(choices=[
                    ("scheduled", "Scheduled"), ("active", "Active"),
                    ("interrupted", "Interrupted"), ("finalizing", "Finalizing"),
                    ("completed", "Completed"), ("cancelled", "Cancelled"),
                ], default="scheduled", max_length=16)),
                ("revision", models.PositiveBigIntegerField(default=0)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("shift", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="periods", to="classroom_access.classshift")),
                ("teacher", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="assigned_institution_periods", to=settings.AUTH_USER_MODEL)),
                ("teaching_session", models.OneToOneField(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="institution_period", to="teaching.teachingsession")),
            ],
            options={"ordering": ["shift__opens_at", "position"]},
        ),
        migrations.CreateModel(
            name="TeacherDailyPin",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("local_date", models.DateField()),
                ("pin_verifier", models.CharField(max_length=64)),
                ("issued_at", models.DateTimeField(auto_now_add=True)),
                ("revoked_at", models.DateTimeField(blank=True, null=True)),
                ("generation", models.PositiveIntegerField(default=1)),
                ("institution", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="classroom_daily_pins", to="operations.institution")),
                ("issued_by", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="issued_classroom_daily_pins", to=settings.AUTH_USER_MODEL)),
                ("teacher", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="institution_daily_pins", to=settings.AUTH_USER_MODEL)),
            ],
        ),
        migrations.CreateModel(
            name="ClassroomAccessAudit",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("action", models.CharField(max_length=64)),
                ("target_id", models.CharField(blank=True, max_length=64)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("actor", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="classroom_access_audit_events", to=settings.AUTH_USER_MODEL)),
                ("classroom", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="classroom_access_audit", to="classrooms.classroom")),
                ("institution", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="classroom_access_audit", to="operations.institution")),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.AddConstraint(
            model_name="classshift",
            constraint=models.UniqueConstraint(fields=("classroom", "local_date", "label"), name="unique_class_shift_date_label"),
        ),
        migrations.AddConstraint(
            model_name="teachingperiod",
            constraint=models.UniqueConstraint(fields=("shift", "position"), name="unique_class_shift_period_position"),
        ),
        migrations.AddConstraint(
            model_name="teacherdailypin",
            constraint=models.UniqueConstraint(fields=("institution", "teacher", "local_date"), name="unique_institution_teacher_day_pin"),
        ),
        migrations.AddConstraint(
            model_name="teacherdailypin",
            constraint=models.UniqueConstraint(fields=("institution", "local_date", "pin_verifier"), name="unique_institution_day_pin_value"),
        ),
    ]
