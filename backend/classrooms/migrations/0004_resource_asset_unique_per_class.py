from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("classrooms", "0003_resourceasset_resource_asset"),
    ]

    operations = [
        migrations.AddConstraint(
            model_name="resource",
            constraint=models.UniqueConstraint(
                condition=models.Q(("asset__isnull", False)),
                fields=("classroom", "asset"),
                name="uniq_classroom_resource_asset",
            ),
        ),
    ]
