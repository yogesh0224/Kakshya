"""Staff subscription register. Counts refer to plan records, not payments."""
from datetime import timedelta

from django.db.models import Count, Exists, F, OuterRef, Q, Subquery
from django.utils import timezone
from rest_framework.response import Response

from .models import InstitutionMembership, Subscription


def plan_directory(rows, params, serialize):
    org = params.get("target_type") == "institution"
    now = timezone.now()
    valid = Q(status__in=["active", "trialing"])
    current = valid & Q(starts_at__lte=now) & (Q(ends_at=None) | Q(ends_at__gt=now))
    filters = {
        "all": Q(), "current": current,
        "expiring": current & Q(ends_at__lte=now + timedelta(days=30)),
        "trial": current & Q(status="trialing"),
        "scheduled": valid & Q(starts_at__gt=now),
        "paused": Q(status="paused"),
        "expired": Q(status="expired") | (valid & Q(ends_at__lte=now)),
        "canceled": Q(status="canceled"),
    }
    sorts = {"expiry": (F("ends_at").asc(nulls_last=True),), "updated": ("-updated_at",),
             "newest": ("-starts_at",)}
    selected = params.get("focus", "all")
    order = params.get("order", "updated")
    plan = params.get("plan", "")
    try:
        page = int(params.get("page", "1"))
    except ValueError:
        page = 0
    if (params.get("target_type") not in ("user", "institution") or page < 1
            or order not in sorts or selected not in filters or (plan and plan not in Subscription.Plan.values)):
        return Response({"detail": "Invalid subscription filter."}, status=400)
    term = params.get("q", "").strip()
    if term:
        if org:
            rows = rows.filter(Q(institution__name__icontains=term) | Q(institution__code__icontains=term)
                               | Q(institution__contact_email__icontains=term))
        else:
            rows = rows.filter(Q(user__display_name__icontains=term) | Q(user__email__icontains=term)
                               | Q(user__username__icontains=term))
    if plan:
        rows = rows.filter(plan=plan)
    counts = rows.aggregate(**{key: Count("pk", filter=condition or None) for key, condition in filters.items()})
    limit = 20
    count = counts[selected]
    page = min(page, max(1, (count + limit - 1) // limit))
    scope = "institution_id" if org else "user_id"
    other = Subscription.objects.filter(current, **{scope: OuterRef(scope)}).exclude(pk=OuterRef("pk"))
    rows = rows.filter(filters[selected]).annotate(overlap=current & Q(Exists(other)))
    if org:
        usage = (InstitutionMembership.objects.filter(institution_id=OuterRef("institution_id"),
                 active=True, role="teacher").order_by().values("institution_id")
                 .annotate(total=Count("pk")).values("total"))
        rows = rows.annotate(used=Subquery(usage))
    records = []
    for item in rows.order_by(*sorts[order], "pk")[(page - 1) * limit:page * limit]:
        record = serialize(item)
        record["overlap"] = item.overlap
        if org:
            record["used"] = item.used or 0
        records.append(record)
    return Response({"count": count, "counts": counts, "page": page, "limit": limit,
                     "as_of": now, "results": records})
