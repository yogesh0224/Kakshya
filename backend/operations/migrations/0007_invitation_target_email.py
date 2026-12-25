from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("operations", "0006_institution_contact_phone")]
    operations = [
        migrations.AddField(
            model_name="institutioninvitation", name="invited_email",
            field=models.EmailField(blank=True, default="", max_length=254),
        ),
    ]
