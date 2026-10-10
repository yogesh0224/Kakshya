from django.core.management.base import BaseCommand
from django.utils import timezone

from authenticate.models import TeachingEntitlement, User


DEMO_USERS = [
    {
        "username": "suresh",
        "email": "suresh@example.com",
        "display_name": "Suresh Adhikari",
        "password": "Kakshya123!",
        "teaching_enabled": True,
    },
    {
        "username": "aarav",
        "email": "aarav@example.com",
        "display_name": "Aarav Shrestha",
        "password": "Kakshya123!",
        "teaching_enabled": False,
    },
]


class Command(BaseCommand):
    help = "Create or refresh Kakshya development demo accounts."

    def handle(self, *args, **options):
        for item in DEMO_USERS:
            user = User.objects.filter(email__iexact=item["email"]).first()
            created = user is None

            if created:
                user = User(
                    username=item["username"],
                    email=item["email"],
                    display_name=item["display_name"],
                )

            user.username = item["username"]
            user.email = item["email"]
            user.display_name = item["display_name"]
            user.is_active = True
            user.must_change_password = False
            user.set_password(item["password"])
            user.save()

            TeachingEntitlement.objects.update_or_create(
                user=user,
                defaults={
                    "enabled": item["teaching_enabled"],
                    "enabled_at": timezone.now() if item["teaching_enabled"] else None,
                    "granted_by": None,
                },
            )

            action = "created" if created else "updated"
            self.stdout.write(self.style.SUCCESS(f"{action}: {item['email']}"))
