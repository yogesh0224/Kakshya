import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("classrooms", "0008_resource_shared_at"),
        ("operations", "0003_institution_roles"),
    ]

    operations = [
        migrations.AddField(
            model_name="classroom",
            name="organization",
            field=models.ForeignKey(
                to="operations.institution",
                on_delete=django.db.models.deletion.PROTECT,
                null=True, blank=True, related_name="classrooms",
            ),
        ),
    ]
