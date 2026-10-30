from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("teaching", "0006_class_memory_bookmarks"),
    ]

    operations = [
        migrations.AddConstraint(
            model_name="teachingsession",
            constraint=models.UniqueConstraint(
                fields=("classroom",),
                condition=models.Q(status="active"),
                name="uniq_active_teaching_session_per_class",
            ),
        ),
    ]
