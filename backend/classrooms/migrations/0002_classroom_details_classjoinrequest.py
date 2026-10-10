import uuid

from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("classrooms", "0001_initial"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="classroom",
            name="institution",
            field=models.CharField(blank=True, max_length=180),
        ),
        migrations.AddField(
            model_name="classroom",
            name="schedule_days",
            field=models.CharField(blank=True, max_length=120),
        ),
        migrations.AddField(
            model_name="classroom",
            name="schedule_time",
            field=models.CharField(blank=True, max_length=120),
        ),
        migrations.CreateModel(
            name="ClassJoinRequest",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("method", models.CharField(default="Class code", max_length=40)),
                ("status", models.CharField(choices=[("pending", "Pending"), ("approved", "Approved"), ("declined", "Declined")], default="pending", max_length=16)),
                ("requested_at", models.DateTimeField(auto_now_add=True)),
                ("resolved_at", models.DateTimeField(blank=True, null=True)),
                ("classroom", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="join_requests", to="classrooms.classroom")),
                ("resolved_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="class_join_requests_resolved", to=settings.AUTH_USER_MODEL)),
                ("user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="class_join_requests", to=settings.AUTH_USER_MODEL)),
            ],
            options={"ordering": ["requested_at"]},
        ),
        migrations.AddConstraint(
            model_name="classjoinrequest",
            constraint=models.UniqueConstraint(fields=("classroom", "user"), name="uniq_classroom_user_join_request"),
        ),
    ]
