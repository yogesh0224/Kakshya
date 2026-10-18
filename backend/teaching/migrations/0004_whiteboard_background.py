from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("teaching", "0003_annotation_document_revision"),
    ]

    operations = [
        migrations.AddField(
            model_name="whiteboardsheet",
            name="background_style",
            field=models.CharField(
                choices=[
                    ("grid", "Light grid"),
                    ("white", "Plain white"),
                    ("ruled", "Ruled"),
                    ("dots", "Dotted"),
                    ("cream", "Cream"),
                    ("dark", "Dark board"),
                    ("green", "Green chalkboard"),
                ],
                default="grid",
                max_length=16,
            ),
        ),
        migrations.AddField(
            model_name="whiteboardsheet",
            name="background_revision",
            field=models.PositiveBigIntegerField(default=0),
        ),
    ]
