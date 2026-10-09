from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("teaching", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="teachingmoment",
            name="client_key",
            field=models.CharField(blank=True, max_length=160),
        ),
        migrations.AddField(
            model_name="whiteboardsheet",
            name="client_key",
            field=models.CharField(blank=True, max_length=120),
        ),
        migrations.AddConstraint(
            model_name="teachingmoment",
            constraint=models.UniqueConstraint(
                condition=~models.Q(client_key=""),
                fields=("session", "client_key"),
                name="uniq_teaching_moment_client_key_per_session",
            ),
        ),
        migrations.AddConstraint(
            model_name="whiteboardsheet",
            constraint=models.UniqueConstraint(
                condition=~models.Q(client_key=""),
                fields=("session", "client_key"),
                name="uniq_whiteboard_client_key_per_session",
            ),
        ),
    ]
