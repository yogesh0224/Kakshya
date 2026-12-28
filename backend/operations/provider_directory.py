from datetime import timedelta

"""Staff class portfolios. Only organization_id establishes institutional ownership."""
from django.db.models import Count, Exists, F, OuterRef, Q, Subquery
from django.db.models.functions import Lower
from django.utils import timezone

from authenticate.models import User
from classrooms.models import Classroom, ClassMembership
from teaching.models import TeachingSession
from .models import Institution, InstitutionMembership, Subscription


def matching_classes(term):
    teachers = ClassMembership.objects.filter(
        classroom_id=OuterRef("pk"), role="teacher", status="active",
    ).filter(Q(user__display_name__icontains=term) | Q(user__email__icontains=term)
             | Q(user__username__icontains=term))
    return (Q(name__icontains=term) | Q(subject__icontains=term)
            | Q(class_code__icontains=term) | Q(Exists(teachers)))


def independent_tutors():
    personal = Classroom.objects.filter(organization_id=None, created_by_id=OuterRef("pk"))
    eligible = Q(teaching_entitlement__enabled=True, teaching_entitlement__personal_class_creation_allowed=True)
    return User.objects.filter(eligible | Q(Exists(personal))).annotate(
        enabled=Exists(User.objects.filter(pk=OuterRef("pk"), is_active=True).filter(eligible)))


def current_terms(org, now):
    target = {"institution_id": OuterRef("pk")} if org else {"user_id": OuterRef("pk"), "institution": None}
    return Subscription.objects.filter(
        **target, status__in=["active", "trialing"], starts_at__lte=now,
    ).filter(Q(ends_at=None) | Q(ends_at__gt=now))


def expiring_terms(org, now):
    return current_terms(org, now).filter(ends_at__lte=now + timedelta(days=30)).order_by("ends_at")


def directory(kind, params, page, limit):
    org = kind == "institutions"
    term = params.get("q", "").strip()
    now = timezone.now()
    if org:
        members = InstitutionMembership.objects.filter(institution_id=OuterRef("pk"), active=True)
        owner = members.filter(role="owner").order_by("pk")
        plan = Subscription.objects.filter(institution_id=OuterRef("pk")).order_by("-updated_at", "-pk")
        rows = Institution.objects.annotate(
            label=F("name"), owner_name=Subquery(owner.values("user__display_name")[:1]),
            owner_email=Subquery(owner.values("user__email")[:1]),
            teachers=Subquery(members.filter(role="teacher").order_by().values("institution_id")
                              .annotate(n=Count("pk")).values("n")),
            **{key: Subquery(plan.values(key)[:1]) for key in ("starts_at", "ends_at", "status", "teacher_seats")},
        )
        if term:
            rows = rows.filter(Q(name__icontains=term) | Q(code__icontains=term)
                               | Q(contact_email__icontains=term) | Q(contact_phone__icontains=term)
                               | Q(Exists(members.filter(Q(user__display_name__icontains=term)
                                                        | Q(user__email__icontains=term))))
                               | Q(Exists(Classroom.objects.filter(organization_id=OuterRef("pk")).filter(matching_classes(term)))))
        attention = (~Q(active=True) | ~Q(Exists(owner)) | Q(status__isnull=True)
                     | ~Q(status__in=["active", "trialing"]) | Q(starts_at__gt=now)
                     | Q(ends_at__lte=now) | Q(teachers__gt=F("teacher_seats")))
        relation = "classrooms"
        owned = Q(classrooms__pk__isnull=False)
    else:
        personal = Classroom.objects.filter(organization_id=None, created_by_id=OuterRef("pk"))
        rows = independent_tutors().annotate(label=F("display_name"))
        if term:
            rows = rows.filter(Q(display_name__icontains=term) | Q(email__icontains=term)
                               | Q(username__icontains=term) | Q(Exists(personal.filter(matching_classes(term)))))
        attention = Q(enabled=False)
        relation = "created_classrooms"
        owned = Q(created_classrooms__organization_id=None)

    if params.get("focus") == "expiring":
        terms = expiring_terms(org, now)
        rows = rows.filter(Exists(terms)).annotate(expiry=Subquery(terms.values("ends_at")[:1]))
    live = TeachingSession.objects.filter(status="active").order_by().values("classroom_id")
    rows = rows.annotate(
        total=Count(relation, filter=owned),
        live=Count(relation, filter=owned & Q(**{relation + "__pk__in": live})),
        suspended=Count(relation, filter=owned & Q(**{relation + "__operational_status": "suspended"})),
    )
    filters = {"all": Q(), "expiring": Q(), "attention": attention, "live": Q(live__gt=0),
               "suspended": Q(suspended__gt=0), "empty": Q(total=0)}
    orders = {"name": (), "classes": ("-total",), "live": ("-live",)}
    rows = rows.filter(filters[params.get("focus", "all")]).order_by(
        *orders[params.get("sort", "name")], Lower("label"), "pk")
    count = rows.count()
    page = min(page, max(1, (count + limit - 1) // limit))
    results = []
    for row in rows[(page - 1) * limit:page * limit]:
        data = dict(id=str(row.pk), name=row.label, classes=row.total, live=row.live, suspended=row.suspended)
        if org:
            data.update(code=row.code, active=row.active, teachers=row.teachers or 0,
                        owner=row.owner_name or row.owner_email, contact=row.contact_email,
                        plan=dict(status=row.status, starts_at=row.starts_at, ends_at=row.ends_at,
                                  teacher_seats=row.teacher_seats) if row.status else None)
        else:
            data.update(name=row.label or row.username, contact=row.email or row.username, enabled=row.enabled)
        if params.get("focus") == "expiring":
            data["expiry"] = row.expiry
        results.append(data)
    return dict(count=count, page=page, limit=limit, results=results, directory=kind)
