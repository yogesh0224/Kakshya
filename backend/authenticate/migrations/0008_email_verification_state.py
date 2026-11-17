from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("authenticate", "0007_personal_class_permission"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="EmailVerificationState",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("required_for_activation", models.BooleanField(default=False)),
                ("verified_at", models.DateTimeField(blank=True, null=True)),
                ("verified_email", models.EmailField(blank=True, default="", max_length=254)),
                ("pending_email", models.EmailField(blank=True, default="", max_length=254)),
                ("token_nonce", models.CharField(blank=True, default="", max_length=96)),
                ("last_sent_at", models.DateTimeField(blank=True, null=True)),
                ("user", models.OneToOneField(
                    on_delete=django.db.models.deletion.CASCADE,
                    related_name="email_verification_state", to=settings.AUTH_USER_MODEL,
                )),
            ],
        ),
    ]
