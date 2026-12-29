from django.db import migrations, models


def mark_proven_self_registration(apps, schema_editor):
    User = apps.get_model("authenticate", "User")
    # The original activation challenge was created only for self-registration.
    # Unknown legacy/managed accounts deliberately remain false.
    User.objects.using(schema_editor.connection.alias).filter(
        email_verification_state__required_for_activation=True,
    ).update(self_service_account=True)


class Migration(migrations.Migration):
    dependencies = [("authenticate", "0012_google_oauth_challenge")]
    operations = [
        migrations.AddField(
            model_name="user", name="self_service_account",
            field=models.BooleanField(default=False, editable=False),
        ),
        migrations.RunPython(mark_proven_self_registration, migrations.RunPython.noop),
    ]
