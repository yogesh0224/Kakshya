"""Read-only integrity counters for the current institution database.

No repairs, data migrations, model saves, or identity information are emitted.
This is a diagnostic of recorded state, NOT a test-runner or billing gate.
"""
import json

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.db.models import Count, Exists, OuterRef, Q, Subquery
from django.utils import timezone

from classrooms.models import ClassMembership
from operations.models import (
    Institution, InstitutionAccessRequest, InstitutionMembership, Subscription,
)


OWNER = InstitutionMembership.Role.OWNER
TEACHER = InstitutionMembership.Role.TEACHER
STUDENT = InstitutionMembership.Role.STUDENT
CURRENT_STATUSES = (Subscription.Status.ACTIVE, Subscription.Status.TRIALING)


def count_unmatched_assignments(class_role, allowed_institution_roles):
    """Active class roles without the institution role required to use them."""
    institution_role = InstitutionMembership.objects.filter(
        institution_id=OuterRef("classroom__organization_id"),
        user_id=OuterRef("user_id"),
        active=True,
        role__in=allowed_institution_roles,
    )
    return (
        ClassMembership.objects.filter(
            classroom__organization__isnull=False,
            status=ClassMembership.Status.ACTIVE,
            role=class_role,
        )
        .annotate(matching_institution_role=Exists(institution_role))
        .filter(matching_institution_role=False)
        .count()
    )


def read_institution_integrity():
    """Only SELECT queries; report counts, never names, emails or row IDs."""
    latest_recorded_seats = (
        Subscription.objects.filter(
            institution_id=OuterRef("pk"), status__in=CURRENT_STATUSES,
        )
        .order_by("-updated_at", "-pk")
        .values("teacher_seats")[:1]
    )
    institutions = Institution.objects.annotate(
        owner_count=Count(
            "memberships",
            filter=Q(memberships__role=OWNER, memberships__active=True),
            distinct=True,
        ),
        teacher_count=Count(
            "memberships",
            filter=Q(memberships__role=TEACHER, memberships__active=True),
            distinct=True,
        ),
        recorded_teacher_seats=Subquery(latest_recorded_seats),
    )

    report = {
        "institutions": 0,
        "active_institutions_without_owner": 0,
        "active_institutions_with_multiple_owners": 0,
        "recorded_teacher_seat_overages": 0,
        "active_teacher_assignments_without_matching_institution_role": 0,
        "active_student_assignments_without_matching_institution_role": 0,
        "approved_requests_without_institution": 0,
        "approved_requests_without_active_requester_owner_role": 0,
        "current_status_subscriptions_past_end_date": 0,
    }

    for item in institutions.values(
        "active", "owner_count", "teacher_count", "recorded_teacher_seats",
    ).iterator(chunk_size=500):
        report["institutions"] += 1
        if item["active"] and item["owner_count"] == 0:
            report["active_institutions_without_owner"] += 1
        if item["active"] and item["owner_count"] > 1:
            report["active_institutions_with_multiple_owners"] += 1
        if (
            item["recorded_teacher_seats"] is not None
            and item["teacher_count"] > item["recorded_teacher_seats"]
        ):
            report["recorded_teacher_seat_overages"] += 1

    report["active_teacher_assignments_without_matching_institution_role"] = (
        count_unmatched_assignments(
            ClassMembership.Role.TEACHER,
            (
                InstitutionMembership.Role.TEACHER,
                InstitutionMembership.Role.OWNER,
                InstitutionMembership.Role.COORDINATOR,
                InstitutionMembership.Role.MANAGER,
            ),
        )
    )
    report["active_student_assignments_without_matching_institution_role"] = (
        count_unmatched_assignments(
            ClassMembership.Role.STUDENT, (InstitutionMembership.Role.STUDENT,),
        )
    )

    approved = InstitutionAccessRequest.objects.filter(
        status=InstitutionAccessRequest.Status.APPROVED,
    )
    report["approved_requests_without_institution"] = approved.filter(
        institution__isnull=True,
    ).count()
    requester_owner = InstitutionMembership.objects.filter(
        institution_id=OuterRef("institution_id"),
        user_id=OuterRef("requester_id"),
        role=OWNER,
        active=True,
    )
    report["approved_requests_without_active_requester_owner_role"] = (
        approved.filter(institution__isnull=False)
        .annotate(requester_is_current_owner=Exists(requester_owner))
        .filter(requester_is_current_owner=False)
        .count()
    )
    report["current_status_subscriptions_past_end_date"] = (
        Subscription.objects.filter(
            institution__isnull=False,
            status__in=CURRENT_STATUSES,
            ends_at__lte=timezone.now(),
        ).count()
    )
    return report


class Command(BaseCommand):
    help = (
        "Read-only institution access integrity report. No migrations, "
        "data writes, cleanup, or test database."
    )
    requires_system_checks = []
    requires_migrations_checks = False

    def add_arguments(self, parser):
        parser.add_argument(
            "--json", action="store_true", dest="as_json",
            help="Print aggregate counts as JSON with no personal information.",
        )

    def handle(self, *args, **options):
        # On PostgreSQL the DB itself enforces read-only access, even if a
        # future report accidentally introduces a write. No nested transaction:
        # SET TRANSACTION must precede the first query in this transaction.
        if connection.vendor == "postgresql":
            if connection.in_atomic_block or not connection.get_autocommit():
                raise CommandError("Run the integrity audit outside an existing transaction.")
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
                report = read_institution_integrity()
        else:
            # SQLite development fallback uses the same SELECT-only queries,
            # but does not provide the PostgreSQL read-only enforcement.
            report = read_institution_integrity()
        if options["as_json"]:
            self.stdout.write(json.dumps(report, sort_keys=True))
            return
        self.stdout.write("Institution integrity audit (read-only)")
        for name, count in report.items():
            self.stdout.write(f"{name.replace('_', ' ')}: {count}")
        self.stdout.write(
            "Findings require human review. Older ownerless institutions, "
            "revoked memberships, and expired recorded terms may be intentional."
        )
        self.stdout.write(
            "This does not enforce subscriptions, fix records, or change the database."
        )
