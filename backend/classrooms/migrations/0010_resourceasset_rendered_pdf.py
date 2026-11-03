from django.db import migrations, models

class Migration(migrations.Migration):
    dependencies = [("classrooms", "0009_organizations")]
    operations = [
        migrations.AddField(
            model_name="resourceasset", name="rendered_pdf",
            field=models.FileField(blank=True, max_length=500, upload_to="private/pptx-rendered/"),
        ),
        migrations.AddField(
            model_name="resourceasset", name="rendered_pdf_source_sha256",
            field=models.CharField(blank=True, default="", max_length=64),
        ),
    ]
