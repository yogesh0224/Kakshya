"""Seed the browser CI identities ONLY in a disposable PostgreSQL test DB.

Default mode is read-only verification. Seeding explicitly requires --seed,
a recognized test database name, and an empty users table. Never create CI
accounts in a regular Kakshya development or production database.
"""
import argparse
import os
import sys
from pathlib import Path


TEST_DATABASE_NAMES = {"kakshya_test", "kakshya_browser_test"}
FIXTURES = [
    ("ci-teacher", "ci-teacher@example.test", "CI Teacher", False, True),
    ("ci-learner", "ci-learner@example.test", "CI Learner", False, False),
    ("ci-outsider", "ci-outsider@example.test", "CI Outsider", False, False),
    ("ci-operator", "ci-operator@example.test", "CI Operator", True, False),
    ("ci-phase4-operator", "ci-phase4-operator@example.test", "Phase4 Operator", True, False),
    ("ci-revocable-teacher", "ci-revocable-teacher@example.test", "CI Revocable Teacher", False, True),
]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--seed", action="store_true",
        help="Create browser fixtures in a NEW, EMPTY, isolated PostgreSQL test DB",
    )
    args = parser.parse_args()

    root = Path(__file__).resolve().parents[1]
    sys.path.insert(0, str(root / "backend"))
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "kakshya.settings")

    import django
    django.setup()
    from django.db import connection, transaction
    from authenticate.models import TeachingEntitlement, User

    db_name = str(connection.settings_dict["NAME"])
    print(f"Django configured database: {db_name}", flush=True)
    if connection.vendor != "postgresql" or db_name not in TEST_DATABASE_NAMES:
        parser.error(
            "Refusing browser fixture access: only a disposable PostgreSQL "
            "database named kakshya_browser_test or kakshya_test is accepted. "
            'Set POSTGRES_DB in the Django server terminal; NEVER change '
            "the normal kakshya database or seed a personal database."
        )

    password = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")
    if args.seed:
        # If fixtures already exist, never reset their passwords or modify them.
        # A partially populated or mixed-use database is not safe to auto-fix.
        current_count = User.objects.count()
        if current_count == 0:
            with transaction.atomic():
                for username, email, name, is_staff, can_teach in FIXTURES:
                    user = User.objects.create_user(
                        username=username,
                        email=email,
                        display_name=name,
                        password=password,
                        is_staff=is_staff,
                    )
                    if can_teach:
                        TeachingEntitlement.objects.create(user=user, enabled=True)
            print("Created 6 isolated browser fixture accounts.", flush=True)
        else:
            print(
                f"Existing user rows: {current_count}. Not modifying any existing "
                "accounts; checking fixture status instead.",
                flush=True,
            )

    issues = []
    expected_emails = {email for _, email, _, _, _ in FIXTURES}
    all_users = list(User.objects.all())
    if len(all_users) != len(FIXTURES):
        issues.append(f"expected exactly 6 fixture users, found {len(all_users)}")
    if any(user.email not in expected_emails for user in all_users):
        issues.append("unexpected users are present; do not run browser tests on this DB")

    for username, email, name, is_staff, can_teach in FIXTURES:
        user = next((value for value in all_users if value.email == email), None)
        if user is None:
            issues.append(f"missing {email}")
        elif user.username != username or user.is_staff != is_staff or not user.check_password(password):
            issues.append(f"fixture identity or password mismatch for {email}")
        elif can_teach and not TeachingEntitlement.objects.filter(user=user, enabled=True).exists():
            issues.append(f"missing teacher entitlement for {email}")

    if issues:
        for issue in issues:
            print("Browser fixture check failed: " + issue, file=sys.stderr)
        print(
            "Use a NEW isolated PostgreSQL browser-test database for seeding; "
            "do not reset or overwrite existing accounts.",
            file=sys.stderr,
        )
        return 2

    print("Browser fixture accounts verified in isolated test database.", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
