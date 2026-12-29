from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("authenticate", "0011_google_identity")]
    operations = [
        migrations.CreateModel(
            name="GoogleOAuthChallenge",
            fields=[
                ("state_digest", models.CharField(editable=False, max_length=64, primary_key=True, serialize=False)),
                ("expires_at", models.DateTimeField(db_index=True)),
            ],
        ),
    ]
