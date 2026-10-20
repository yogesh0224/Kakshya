from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("authenticate", "0005_managed_account_password_state"),
    ]

    operations = [
        migrations.AddField(
            model_name="user", name="phone",
            field=models.CharField(blank=True, max_length=80),
        ),
        migrations.AddField(
            model_name="user", name="institution",
            field=models.CharField(blank=True, max_length=180),
        ),
    ]
