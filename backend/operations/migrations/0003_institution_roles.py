from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("operations", "0002_institution_subscription"),
    ]

    operations = [
        migrations.AlterField(
            model_name="institutionmembership",
            name="role",
            field=models.CharField(
                max_length=16,
                default="teacher",
                choices=[
                    ("owner", "Owner"), ("coordinator", "Coordinator"),
                    ("teacher", "Teacher"), ("student", "Student"),
                    ("manager", "Manager (legacy)"),
                ],
            ),
        ),
    ]
