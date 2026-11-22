from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("operations", "0005_institution_access_requests"),
    ]

    operations = [
        migrations.AddField(
            model_name="institution",
            name="contact_phone",
            field=models.CharField(blank=True, default="", max_length=16),
        ),
        migrations.AddField(
            model_name="institutionaccessrequest",
            name="contact_phone",
            field=models.CharField(blank=True, default="", max_length=16),
        ),
    ]
