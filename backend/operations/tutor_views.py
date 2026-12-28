from datetime import timedelta
from zoneinfo import ZoneInfo

from django.db.models import Count, Exists, Min, OuterRef, Q
from django.db.models.functions import Lower, TruncDate
from django.utils import timezone
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from authenticate.models import User
from classrooms.models import Classroom, ClassMembership
from teaching.models import TeachingSession
from .billing_views import serialize_subscription
from .models import Subscription


def session_week(sessions, now):
    zone = ZoneInfo("Asia/Kathmandu")
    first = now.astimezone(zone).replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=6)
    counts = dict(sessions.filter(started_at__range=(first, now)).order_by()
                  .values_list(TruncDate("started_at", tzinfo=zone)).annotate(total=Count("pk")))
    days = (first.date() + timedelta(days=n) for n in range(7))
    return [{"date": day.isoformat(), "sessions": counts.get(day, 0)} for day in days]


class AdminTutorDetailView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request, tutor_id):
        rooms = Classroom.objects.filter(created_by_id=tutor_id, organization_id=None)
        tutor = User.objects.select_related("teaching_entitlement").filter(pk=tutor_id).first()
        access = getattr(tutor, "teaching_entitlement", None)
        independent = bool(access and access.enabled and access.personal_class_creation_allowed)
        if not tutor or (not independent and not rooms.exists()):
            return Response({"detail": "Independent tutor unavailable."}, status=404)
        students = ClassMembership.objects.filter(classroom__in=rooms, role="student")
        plans = Subscription.objects.filter(user=tutor, institution=None).select_related("user").order_by("-updated_at", "-pk")
        params = request.query_params
        section = params.get("section", "overview")
        if section == "overview":
            now = timezone.now()
            sessions = TeachingSession.objects.filter(classroom__in=rooms)
            open_session = TeachingSession.objects.filter(classroom_id=OuterRef("pk"), status="active")
            totals = rooms.aggregate(
                classes=Count("pk"), live=Count("pk", filter=Exists(open_session)),
                **{key: Count("pk", filter=Q(operational_status=key)) for key in Classroom.OperationalStatus.values},
            )
            active = students.filter(status="active").aggregate(
                students=Count("user_id", distinct=True), enrollments=Count("pk"))
            current = plans.filter(status__in=["trialing", "active"], starts_at__lte=now).filter(
                Q(ends_at=None) | Q(ends_at__gt=now))
            latest = current.first() or plans.first()
            return Response({
                "id": str(tutor.pk), "name": str(tutor), "contact": tutor.email or tutor.username,
                "enabled": independent and tutor.is_active, "staff": tutor.is_staff,
                "week": session_week(sessions, now), "current_count": current.count(),
                "plan": serialize_subscription(latest) if latest else None, **totals, **active,
            })
        try:
            page = int(params.get("page", "1"))
        except ValueError:
            page = 0
        status = params.get("status", "active")
        if page < 1 or section not in ("students", "plans") or status not in ClassMembership.Status.values:
            return Response({"detail": "Invalid tutor filter."}, status=400)
        if section == "students":
            students = students.filter(status=status)
            term = params.get("q", "").strip()
            if term:
                students = students.filter(Q(user__display_name__icontains=term) |
                                           Q(user__email__icontains=term) | Q(user__username__icontains=term))
            rows = (students.values("user_id", "user__display_name", "user__username", "user__email", "user__is_active")
                    .annotate(classes=Count("pk"), joined=Min("joined_at"))
                    .order_by(Lower("user__display_name"), "user_id"))
        else:
            rows = plans
        count, limit = rows.count(), 20
        page = min(page, max(1, (count + limit - 1) // limit))
        records = rows[(page - 1) * limit:page * limit]
        results = [serialize_subscription(item) for item in records] if section == "plans" else [{
            "id": str(row["user_id"]), "name": row["user__display_name"] or row["user__username"],
            "contact": row["user__email"] or row["user__username"], "enabled": row["user__is_active"],
            "classes": row["classes"], "joined": row["joined"],
        } for row in records]
        return Response({"count": count, "limit": limit, "page": page, "results": results})
