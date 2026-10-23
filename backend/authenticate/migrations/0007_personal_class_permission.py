from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("authenticate", "0006_user_profile_fields"),
    ]

    operations = [
        migrations.AddField(
            model_name="teachingentitlement",
            name="personal_class_creation_allowed",
            field=models.BooleanField(default=True),
        ),
    ]
