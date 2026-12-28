"""Aggregate each class once, using its organization link rather than a user's roles."""
from datetime import timedelta
from zoneinfo import ZoneInfo

from django.db.models import Count, Exists, Q
from django.db.models.functions import TruncDate

from authenticate.models import User
from classrooms.models import Classroom, ClassMembership
from teaching.models import TeachingSession
from .models import Institution
from .provider_directory import current_terms, expiring_terms, independent_tutors


def overview_analytics(now):
    zone = ZoneInfo("Asia/Kathmandu")
    first = now.astimezone(zone).replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=6)
    previous = (first - timedelta(days=7), now - timedelta(days=7))
    days = [(first + timedelta(days=i)).date() for i in range(7)]
    groups = {}
    for key, providers in (("tutors", independent_tutors()), ("institutions", Institution.objects.all())):
        org = key == "institutions"
        group = providers.aggregate(
            providers=Count("pk"),
            current=Count("pk", filter=Exists(current_terms(org, now))),
            expiring=Count("pk", filter=Exists(expiring_terms(org, now))),
        )
        group.update(classes=0, live=0, suspended=0, students=0, enrollments=0,
                     previous={"sessions": 0, "classes": 0},
                     days=[{"sessions": 0, "classes": 0} for _ in days])
        groups[key] = group

    def split(queryset, path, **counts):
        # Group by a boolean, never by every individual institution.
        for row in queryset.order_by().values(personal=Q(**{path + "__isnull": True})).annotate(**counts):
            group = groups["tutors" if row.pop("personal") else "institutions"]
            group.update(row)

    split(Classroom.objects, "organization_id", classes=Count("pk"),
          suspended=Count("pk", filter=Q(operational_status="suspended")))
    split(ClassMembership.objects.filter(role="student", status="active"), "classroom__organization_id",
          students=Count("user_id", distinct=True), enrollments=Count("pk"))
    split(TeachingSession.objects.filter(status="active"), "classroom__organization_id", live=Count("pk"))

    # Match today's partial day to the same Nepal time seven days ago.
    for model, field, path, metric in (
        (Classroom, "created_at", "organization_id", "classes"),
        (TeachingSession, "started_at", "classroom__organization_id", "sessions"),
    ):
        rows = (model.objects.filter(Q(**{field + "__range": previous}) | Q(**{field + "__range": (first, now)}))
                .order_by().values(day=TruncDate(field, tzinfo=zone), personal=Q(**{path + "__isnull": True}))
                .annotate(total=Count("pk")))
        for row in rows:
            group = groups["tutors" if row["personal"] else "institutions"]
            offset = (row["day"] - first.date()).days
            if offset < 0:
                group["previous"][metric] += row["total"]
            else:
                group["days"][offset][metric] = row["total"]

    accounts = dict(User.objects.filter(date_joined__range=(first, now)).order_by()
                    .values_list(TruncDate("date_joined", tzinfo=zone)).annotate(total=Count("pk")))
    activity = [{
        "date": day.isoformat(), "accounts": accounts.get(day, 0),
        **{metric: sum(group["days"][index][metric] for group in groups.values())
           for metric in ("classes", "sessions")},
    } for index, day in enumerate(days)]
    return groups, activity
