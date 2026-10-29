from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ("classrooms", "0004_resource_asset_unique_per_class"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="classroom",
            name="moderated_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="classroom",
            name="moderation_reason",
            field=models.TextField(blank=True),
        ),
        migrations.AddField(
            model_name="classroom",
            name="operational_status",
            field=models.CharField(choices=[("active", "Active"), ("suspended", "Suspended"), ("archived", "Archived")], db_index=True, default="active", max_length=16),
        ),
        migrations.AddField(
            model_name="classroom",
            name="moderated_by",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="moderated_classrooms", to=settings.AUTH_USER_MODEL),
        ),
    ]
