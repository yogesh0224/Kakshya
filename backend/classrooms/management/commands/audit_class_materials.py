"""Read-only audit of personal teaching files in an existing PostgreSQL database.

Usage:
    python backend/manage.py audit_class_materials \\
        --class-id <uuid> --teacher "Teacher display name or login"

This command never writes to the database or files. Do not use Django's
test runner for this audit: the normal test runner creates a test database.
"""
from uuid import UUID

from django.core.management.base import BaseCommand, CommandError
from django.db.models import Q

from authenticate.models import User
from classrooms.access import active_teacher_membership
from classrooms.models import Classroom, Resource, ResourceAsset


def file_is_owned_by_teacher(resource, teacher_id):
    return (
        resource.uploaded_by_id == teacher_id
        and resource.asset_id is not None
        and resource.asset.uploaded_by_id == teacher_id
    )


def expected_resource_for_teacher(resource, teacher_id):
    if resource.uploaded_by_id != teacher_id:
        return False
    if resource.kind == Resource.Kind.LINK:
        return resource.asset_id is None
    return file_is_owned_by_teacher(resource, teacher_id)


class Command(BaseCommand):
    help = (
        "Inspect material ownership for one teacher and class without modifying "
        "the current database, creating a test database, or opening uploaded files."
    )

    def add_arguments(self, parser):
        parser.add_argument("--class-id", required=True, help="Classroom UUID")
        parser.add_argument(
            "--teacher", required=True,
            help="Teacher username, email, exact display name, or UUID",
        )

    def handle(self, *args, **options):
        raw_teacher = options["teacher"].strip()
        raw_class = options["class_id"]
        try:
            class_id = UUID(raw_class)
        except (ValueError, TypeError):
            raise CommandError("--class-id must be a valid UUID") from None

        classroom = Classroom.objects.filter(pk=class_id).first()
        if not classroom:
            raise CommandError("Class was not found in the configured database.")

        matches = User.objects.filter(
            Q(username__iexact=raw_teacher)
            | Q(email__iexact=raw_teacher)
            | Q(display_name__iexact=raw_teacher)
        )
        try:
            matches = matches | User.objects.filter(pk=UUID(raw_teacher))
        except (ValueError, TypeError):
            pass
        teachers = list(matches.distinct()[:2])
        if not teachers:
            raise CommandError(
                "No teacher matched. Use their exact login username or email."
            )
        if len(teachers) != 1:
            raise CommandError(
                "Multiple users have that display name; use a username or email."
            )

        teacher = teachers[0]
        allowed_membership = active_teacher_membership(teacher, classroom)
        assets = list(
            ResourceAsset.objects.filter(uploaded_by=teacher).order_by("created_at")
        )
        materials = list(
            Resource.objects.filter(classroom=classroom)
            .select_related("asset", "uploaded_by", "asset__uploaded_by")
            .order_by("created_at", "id")
        )

        self.stdout.write(
            f"Database: {self._db_name()} | Class: {classroom.name} ({classroom.id})"
        )
        self.stdout.write(f"Teacher: {teacher} ({teacher.id})")
        self.stdout.write(
            f"Active teacher membership: {'yes' if allowed_membership else 'NO'}"
        )
        self.stdout.write(f"My Library asset count: {len(assets)}")
        for asset in assets:
            self.stdout.write(
                f"  LIBRARY: {asset.original_name!r} | asset={asset.id}"
            )

        self.stdout.write(f"Classroom material rows (all uploaders): {len(materials)}")
        visible = []
        for resource in materials:
            should_show = expected_resource_for_teacher(resource, teacher.id)
            if should_show:
                visible.append(resource)
            owner = resource.uploaded_by
            owner_label = owner.display_name or owner.username
            if resource.asset_id:
                asset_owner = resource.asset.uploaded_by
                asset_label = asset_owner.display_name or asset_owner.username
            else:
                asset_label = "NO LIBRARY ASSET"
            self.stdout.write(
                f"  {'VISIBLE' if should_show else 'HIDDEN '} "
                f"{resource.name!r} | kind={resource.kind} "
                f"| resource_uploader={owner_label} ({owner.id}) "
                f"| library_uploader={asset_label} "
                f"| asset_id={resource.asset_id or 'none'}"
            )

        self.stdout.write(f"Teacher-visible class materials (current code): {len(visible)}")
        self.stdout.write(
            "Interpretation: a file is available to this teacher only if both its "
            "class Resource and its My Library asset belong to this account. "
            "Links require class Resource ownership. No data was modified."
        )

    @staticmethod
    def _db_name():
        from django.db import connection
        return connection.settings_dict["NAME"]
