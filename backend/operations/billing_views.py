from uuid import UUID
import re

from django.db import models, transaction
from django.db.models.functions import Lower
from django.utils import timezone
from teaching.models import TeachingSession
from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from authenticate.models import User
from classrooms.models import ClassMembership
from classroom_access.revocation import unfinished_board_turn_exists, UNFINISHED_BOARD_LESSON

from .models import Institution, InstitutionMembership, Subscription
from .services import record_admin_action
from .plan_directory import plan_directory


ACTIVE_SUBSCRIPTION_STATUSES = {
    Subscription.Status.ACTIVE,
    Subscription.Status.TRIALING,
}


def parse_seat_count(value):
    """Reject JSON booleans, fractional and out-of-range database values."""
    if type(value) is int:
        seats = value
    elif isinstance(value, str) and re.fullmatch(r"[0-9]{1,10}", value):
        seats = int(value)
    else:
        raise ValueError("Teacher seats must be a positive integer.")
    if not 1 <= seats <= 2_147_483_647:
        raise ValueError("Teacher seats must be a positive integer.")
    return seats


def seat_conflict(institution, seats):
    current_teachers = institution.memberships.filter(
        role=InstitutionMembership.Role.TEACHER, active=True,
    ).count()
    if seats < current_teachers:
        return Response(
            {"detail": f"Teacher seats cannot be lower than the {current_teachers} active institution teachers."},
            status=status.HTTP_409_CONFLICT,
        )
    return None


def serialize_subscription(item):
    return {
        "id": str(item.id),
        "plan": item.plan,
        "status": item.status,
        "teacher_seats": item.teacher_seats,
        "starts_at": item.starts_at,
        "ends_at": item.ends_at,
        "notes": item.notes,
        "created_at": item.created_at,
        "updated_at": item.updated_at,
        "target_type": "institution" if item.institution_id else "user",
        "target": (
            {
                "id": str(item.institution_id),
                "name": item.institution.name,
                "code": item.institution.code,
            }
            if item.institution_id
            else {
                "id": str(item.user_id),
                "name": item.user.display_name,
                "email": item.user.email,
                "username": item.user.username,
            }
        ),
    }


def current_institution_subscription(institution):
    # Respect the list endpoint's prefetched records: one query per school
    # would otherwise turn the staff directory into an N+1 hotspot.
    cached = getattr(institution, "_prefetched_objects_cache", {}).get("subscriptions")
    if cached is not None:
        eligible = [
            item for item in cached
            if item.status in ACTIVE_SUBSCRIPTION_STATUSES
        ]
        return max(eligible, key=lambda item: (item.updated_at, str(item.pk)),
                   default=None)
    return (
        institution.subscriptions.filter(status__in=ACTIVE_SUBSCRIPTION_STATUSES)
        .order_by("-updated_at")
        .first()
    )


def serialize_institution(item):
    cached = getattr(item, "_prefetched_objects_cache", {}).get("memberships")
    memberships = (
        list(cached) if cached is not None
        else list(item.memberships.select_related("user").all())
    )
    teacher_memberships = sorted(
        [
            item for item in memberships
            if item.role == InstitutionMembership.Role.TEACHER and item.active
        ],
        key=lambda member: (member.user.display_name or "", str(member.pk)),
    )
    owner = next(
        (member for member in memberships
         if member.role == InstitutionMembership.Role.OWNER and member.active),
        None,
    )
    subscription = current_institution_subscription(item)
    return {
        "id": str(item.id),
        "name": item.name,
        "code": item.code,
        "contact_email": item.contact_email,
        "contact_phone": item.contact_phone,
        "active": item.active,
        "created_at": item.created_at,
        "teacher_count": len(teacher_memberships),
        "owner": ({
            "id": str(owner.user_id),
            "name": owner.user.display_name or owner.user.username,
            "email": owner.user.email,
        } if owner else None),
        "current_subscription": serialize_subscription(subscription) if subscription else None,
        "teachers": [
            {
                "membership_id": str(membership.id),
                "user_id": str(membership.user_id),
                "name": membership.user.display_name,
                "email": membership.user.email,
                "username": membership.user.username,
                "active": membership.active,
            }
            for membership in teacher_memberships[:200]
        ],
    }


def normalized_code(value, fallback):
    source = str(value or fallback or "").upper()
    code = re.sub(r"[^A-Z0-9_-]+", "-", source).strip("-_")[:40]
    return code or "INSTITUTION"


def unique_institution_code(value, fallback):
    base = normalized_code(value, fallback)
    candidate = base
    suffix = 2
    while Institution.objects.filter(code__iexact=candidate).exists():
        tail = f"-{suffix}"
        candidate = f"{base[:40-len(tail)]}{tail}"
        suffix += 1
    return candidate


def parse_timestamp(value, *, default=None):
    if value in (None, ""):
        return default
    parsed = parse_datetime(str(value))
    if not parsed:
        raise ValueError("Use an ISO date/time value.")
    if timezone.is_naive(parsed):
        parsed = timezone.make_aware(parsed, timezone.get_current_timezone())
    return parsed


class AdminInstitutionListCreateView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        query = str(request.query_params.get("q", "")).strip()
        queryset = Institution.objects.prefetch_related(
            "memberships__user",
            "subscriptions__user",
            "subscriptions__institution",
        ).order_by("name")
        if "org" in request.query_params:
            try:
                queryset = queryset.filter(pk=UUID(request.query_params["org"]))
            except ValueError:
                return Response({"detail": "Invalid institution."}, status=400)
        if query:
            queryset = queryset.filter(
                models.Q(name__icontains=query)
                | models.Q(code__icontains=query)
                | models.Q(contact_email__icontains=query)
            )
        return Response(
            {
                "count": queryset.count(),
                "results": [serialize_institution(item) for item in queryset[:200]],
            }
        )

    def post(self, request):
        name = str(request.data.get("name", "")).strip()
        contact_email = str(request.data.get("contact_email", "")).strip().lower()
        requested_code = str(request.data.get("code", "")).strip()

        if not name:
            return Response({"detail": "Institution name is required."}, status=status.HTTP_400_BAD_REQUEST)
        if len(name) > 180:
            return Response({"detail": "Institution name is too long."}, status=status.HTTP_400_BAD_REQUEST)

        code = unique_institution_code(requested_code, name)
        if requested_code and code.lower() != normalized_code(requested_code, name).lower():
            return Response({"detail": "This institution code is already in use."}, status=status.HTTP_409_CONFLICT)

        institution = Institution.objects.create(
            name=name,
            code=code,
            contact_email=contact_email,
            active=True,
            created_by=request.user,
        )
        record_admin_action(
            actor=request.user,
            action="institution.created",
            target_type="institution",
            target_id=institution.id,
            summary=f"Created institution {institution.name}.",
            metadata={"code": institution.code},
        )
        return Response(serialize_institution(institution), status=status.HTTP_201_CREATED)


class AdminInstitutionDetailView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request, institution_id):
        institution = Institution.objects.filter(pk=institution_id).first()
        if not institution:
            return Response({"detail": "Institution not found."}, status=404)
        members = institution.memberships.filter(active=True)
        params = request.query_params
        if "role" not in params:
            owner = members.filter(role="owner").select_related("user").first()
            courses = institution.classrooms.all()
            assigned = ClassMembership.objects.filter(
                classroom_id=models.OuterRef("pk"), status="active", role="teacher")
            live = TeachingSession.objects.filter(
                classroom_id=models.OuterRef("pk"), status="active")
            totals = courses.aggregate(
                classes=models.Count("pk"),
                live=models.Count("pk", filter=models.Exists(live)),
                suspended=models.Count("pk", filter=models.Q(operational_status="suspended")),
                unstaffed=models.Count("pk", filter=models.Q(operational_status="active") & ~models.Exists(assigned)),
            )
            plan = current_institution_subscription(institution)
            return Response({
                "id": str(institution.pk), "name": institution.name, "code": institution.code,
                "contact_email": institution.contact_email, "contact_phone": institution.contact_phone,
                "active": institution.active, "created_at": institution.created_at,
                "owner": {"id": str(owner.user_id), "name": str(owner.user), "email": owner.user.email} if owner else None,
                "teacher_count": members.filter(role="teacher").count(),
                "student_count": members.filter(role="student").count(),
                "current_subscription": serialize_subscription(plan) if plan else None,
                **totals,
            })

        role = params["role"]
        focus = params.get("focus", "all")
        try:
            page = int(params.get("page", "1"))
        except ValueError:
            page = 0
        if page < 1 or role not in ("teacher", "student") or focus not in ("all", "unassigned", "disabled"):
            return Response({"detail": "Invalid roster filter."}, status=400)
        rows = members.filter(role=role).select_related("user")
        term = params.get("q", "").strip()
        if term:
            rows = rows.filter(models.Q(user__display_name__icontains=term) |
                               models.Q(user__username__icontains=term) | models.Q(user__email__icontains=term))
        assignments = ClassMembership.objects.filter(
            classroom__organization=institution, status="active", role=role, user_id=models.OuterRef("user_id"))
        if focus == "unassigned":
            rows = rows.filter(~models.Exists(assignments))
        elif focus == "disabled":
            rows = rows.filter(user__is_active=False)
        limit = 20
        count = rows.count()
        page = min(page, max(1, (count + limit - 1) // limit))
        rows = rows.annotate(
            classes=models.Subquery(assignments.order_by().values("user_id")
                                    .annotate(n=models.Count("pk")).values("n"))
        ).order_by(Lower("user__display_name"), "pk")[(page - 1) * limit:page * limit]
        return Response({
            "page": page, "limit": limit, "count": count,
            "results": [{
                "membership_id": str(row.pk), "user_id": str(row.user_id), "name": str(row.user),
                "username": row.user.username, "email": row.user.email, "enabled": row.user.is_active,
                "classes": row.classes or 0, "joined_at": row.joined_at,
            } for row in rows],
        })

    def patch(self, request, institution_id):
        institution = Institution.objects.filter(id=institution_id).first()
        if not institution:
            return Response({"detail": "Institution not found."}, status=status.HTTP_404_NOT_FOUND)

        changes = {}
        if "name" in request.data:
            name = str(request.data.get("name", "")).strip()
            if not name:
                return Response({"detail": "Institution name cannot be empty."}, status=status.HTTP_400_BAD_REQUEST)
            if institution.name != name:
                changes["name"] = {"from": institution.name, "to": name}
                institution.name = name

        if "contact_email" in request.data:
            email = str(request.data.get("contact_email", "")).strip().lower()
            if institution.contact_email != email:
                changes["contact_email"] = {"from": institution.contact_email, "to": email}
                institution.contact_email = email

        if "active" in request.data:
            active = request.data.get("active")
            if not isinstance(active, bool):
                return Response({"detail": "active must be true or false."}, status=status.HTTP_400_BAD_REQUEST)
            if institution.active != active:
                changes["active"] = {"from": institution.active, "to": active}
                institution.active = active

        if changes:
            institution.save(update_fields=list(changes.keys()))
            record_admin_action(
                actor=request.user,
                action="institution.updated",
                target_type="institution",
                target_id=institution.id,
                summary=f"Updated institution {institution.name}.",
                metadata={"changes": changes},
            )

        institution = Institution.objects.prefetch_related("memberships__user", "subscriptions").get(id=institution.id)
        return Response(serialize_institution(institution))


class AdminInstitutionTeacherView(APIView):
    permission_classes = [IsAdminUser]

    @transaction.atomic
    def post(self, request, institution_id):
        # Use the same institution row lock as other teacher-seat grants.
        institution = Institution.objects.select_for_update().filter(
            id=institution_id,
        ).first()
        if not institution:
            return Response({"detail": "Institution not found."}, status=status.HTTP_404_NOT_FOUND)
        if not institution.active:
            return Response(
                {"detail": "Activate the institution before adding teachers."},
                status=status.HTTP_409_CONFLICT,
            )

        identifier = str(request.data.get("identifier", "")).strip()
        if not identifier:
            return Response({"detail": "Email or username is required."}, status=status.HTTP_400_BAD_REQUEST)

        user = (
            User.objects.filter(email__iexact=identifier).first()
            or User.objects.filter(username__iexact=identifier).first()
        )
        if not user:
            return Response({"detail": "Account not found."}, status=status.HTTP_404_NOT_FOUND)
        if user.is_staff:
            return Response({"detail": "Staff accounts cannot be assigned as institution teachers here."}, status=status.HTTP_400_BAD_REQUEST)
        if not user.is_active:
            return Response({"detail": "Inactive accounts cannot be assigned to an institution."},
                            status=status.HTTP_409_CONFLICT)

        existing = institution.memberships.filter(user=user, active=True).first()
        if existing and existing.role != InstitutionMembership.Role.TEACHER:
            return Response({
                "detail": "This account already has an institution role. "
                          "Do not replace it using the teacher assignment action.",
            }, status=status.HTTP_409_CONFLICT)

        active_subscription = current_institution_subscription(institution)
        current_teachers = institution.memberships.filter(
            role=InstitutionMembership.Role.TEACHER,
            active=True,
        ).exclude(user=user).count()
        if active_subscription and current_teachers >= active_subscription.teacher_seats:
            return Response(
                {"detail": "This institution has reached its active teacher seat limit."},
                status=status.HTTP_409_CONFLICT,
            )

        membership, _ = InstitutionMembership.objects.update_or_create(
            institution=institution,
            user=user,
            defaults={"role": InstitutionMembership.Role.TEACHER, "active": True},
        )
        record_admin_action(
            actor=request.user,
            action="institution.teacher_added",
            target_type="institution_membership",
            target_id=membership.id,
            summary=f"Added {user.display_name or user.username} to {institution.name}.",
            metadata={"institution_id": str(institution.id), "user_id": str(user.id)},
        )
        return Response(serialize_institution(institution))


class AdminInstitutionTeacherDetailView(APIView):
    permission_classes = [IsAdminUser]

    @transaction.atomic
    def delete(self, request, institution_id, membership_id):
        # An endpoint named "teachers" must never deactivate an owner,
        # coordinator, student or legacy manager membership.
        institution = Institution.objects.select_for_update().filter(
            id=institution_id,
        ).first()
        if not institution:
            return Response({"detail": "Institution not found."}, status=status.HTTP_404_NOT_FOUND)
        membership = InstitutionMembership.objects.select_for_update().select_related(
            "institution", "user",
        ).filter(
            id=membership_id,
            institution=institution,
        ).first()
        if not membership:
            return Response({"detail": "Institution teacher membership not found."}, status=status.HTTP_404_NOT_FOUND)
        if membership.role != InstitutionMembership.Role.TEACHER:
            return Response({
                "detail": "This action only removes teacher memberships. Other institution roles must be managed separately.",
            }, status=status.HTTP_409_CONFLICT)

        if unfinished_board_turn_exists(organization=institution, teacher=membership.user):
            return Response(UNFINISHED_BOARD_LESSON, status=status.HTTP_409_CONFLICT)
        membership.active = False
        membership.save(update_fields=["active"])
        # Keep staff removal consistent with institution-owner removal: an
        # account reattached later must be assigned to each classroom anew.
        # Otherwise its old ACTIVE ClassMembership rows silently restore
        # classroom access as soon as the institution membership is reenabled.
        ClassMembership.objects.filter(
            classroom__organization=institution, user=membership.user,
        ).update(status=ClassMembership.Status.PAUSED)
        from classroom_access.services import revoke_teacher_pins_for_membership_change
        revoke_teacher_pins_for_membership_change(
            institution=institution, teacher=membership.user, actor=request.user,
        )
        record_admin_action(
            actor=request.user,
            action="institution.teacher_removed",
            target_type="institution_membership",
            target_id=membership.id,
            summary=f"Removed {membership.user.display_name or membership.user.username} from {membership.institution.name}.",
            metadata={
                "institution_id": str(membership.institution_id),
                "user_id": str(membership.user_id),
            },
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminSubscriptionListCreateView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        target_type = str(request.query_params.get("target_type", "")).strip().lower()
        queryset = Subscription.objects.select_related("user", "institution").order_by("-updated_at")
        if "org" in request.query_params:
            try:
                queryset = queryset.filter(institution_id=UUID(request.query_params["org"]))
            except ValueError:
                return Response({"detail": "Invalid institution."}, status=400)
        if target_type == "user":
            queryset = queryset.filter(user__isnull=False)
        elif target_type == "institution":
            queryset = queryset.filter(institution__isnull=False)
        elif target_type:
            return Response({"detail": "Unknown subscription target type."}, status=status.HTTP_400_BAD_REQUEST)

        if request.query_params.get("directory") == "plans":
            return plan_directory(queryset, request.query_params, serialize_subscription)

        return Response(
            {
                "count": queryset.count(),
                "results": [serialize_subscription(item) for item in queryset[:300]],
            }
        )

    @transaction.atomic
    def post(self, request):
        target_type = str(request.data.get("target_type", "")).strip().lower()
        target_id = str(request.data.get("target_id", "")).strip()
        plan = str(request.data.get("plan", "")).strip()
        subscription_status = str(request.data.get("status", Subscription.Status.ACTIVE)).strip()
        notes = str(request.data.get("notes", "")).strip()

        if target_type not in {"user", "institution"} or not target_id:
            return Response(
                {"detail": "Choose a user or institution subscription target."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if plan not in Subscription.Plan.values:
            return Response({"detail": "Choose a valid subscription plan."}, status=status.HTTP_400_BAD_REQUEST)
        if subscription_status not in Subscription.Status.values:
            return Response({"detail": "Choose a valid subscription status."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            teacher_seats = parse_seat_count(request.data.get("teacher_seats", 1))
        except (TypeError, ValueError):
            return Response({"detail": "Teacher seats must be a positive integer."}, status=status.HTTP_400_BAD_REQUEST)

        try:
            starts_at = parse_timestamp(request.data.get("starts_at"), default=timezone.now())
            ends_at = parse_timestamp(request.data.get("ends_at"), default=None)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        if ends_at and ends_at <= starts_at:
            return Response({"detail": "Subscription end must be after its start."}, status=status.HTTP_400_BAD_REQUEST)

        user = None
        institution = None
        if target_type == "user":
            user = User.objects.filter(id=target_id, is_staff=False).first()
            if not user:
                return Response({"detail": "Teacher account not found."}, status=status.HTTP_404_NOT_FOUND)
        else:
            # Serialize changes to the institution's seat policy with all
            # teacher-seat grants. This is not a payment entitlement gate.
            institution = Institution.objects.select_for_update().filter(
                id=target_id,
            ).first()
            if not institution:
                return Response({"detail": "Institution not found."}, status=status.HTTP_404_NOT_FOUND)

        if institution and subscription_status in ACTIVE_SUBSCRIPTION_STATUSES:
            conflict = seat_conflict(institution, teacher_seats)
            if conflict is not None:
                return conflict

        item = Subscription.objects.create(
            user=user,
            institution=institution,
            plan=plan,
            status=subscription_status,
            teacher_seats=teacher_seats,
            starts_at=starts_at,
            ends_at=ends_at,
            notes=notes,
            managed_by=request.user,
        )
        record_admin_action(
            actor=request.user,
            action="subscription.created",
            target_type="subscription",
            target_id=item.id,
            summary=f"Created {item.get_plan_display()} subscription for {institution or user}.",
            metadata={"status": item.status, "teacher_seats": item.teacher_seats},
        )
        return Response(serialize_subscription(item), status=status.HTTP_201_CREATED)


class AdminSubscriptionDetailView(APIView):
    permission_classes = [IsAdminUser]

    @transaction.atomic
    def patch(self, request, subscription_id):
        # Inspect the scope first, lock the shared institution row, then read
        # the subscription under that lock so concurrent seat grants and term
        # updates cannot validate against different seat counts.
        scope = Subscription.objects.filter(id=subscription_id).values("institution_id").first()
        if not scope:
            return Response({"detail": "Subscription not found."}, status=status.HTTP_404_NOT_FOUND)
        if scope["institution_id"]:
            Institution.objects.select_for_update().get(id=scope["institution_id"])
        item = Subscription.objects.select_for_update().get(id=subscription_id)
        if "expected_updated_at" in request.data:
            try:
                expected = parse_timestamp(request.data["expected_updated_at"])
            except ValueError:
                return Response({"detail": "Invalid record version."}, status=400)
            if expected != item.updated_at:
                return Response({"detail": "This plan changed. Refresh before editing it again."}, status=409)

        changes = {}
        if "status" in request.data:
            next_status = str(request.data.get("status", "")).strip()
            if next_status not in Subscription.Status.values:
                return Response({"detail": "Choose a valid subscription status."}, status=status.HTTP_400_BAD_REQUEST)
            if item.status != next_status:
                changes["status"] = {"from": item.status, "to": next_status}
                item.status = next_status

        if "plan" in request.data:
            plan = str(request.data.get("plan", "")).strip()
            if plan not in Subscription.Plan.values:
                return Response({"detail": "Choose a valid subscription plan."}, status=status.HTTP_400_BAD_REQUEST)
            if item.plan != plan:
                changes["plan"] = {"from": item.plan, "to": plan}
                item.plan = plan

        if "teacher_seats" in request.data:
            try:
                seats = parse_seat_count(request.data.get("teacher_seats"))
            except (TypeError, ValueError):
                return Response({"detail": "Teacher seats must be a positive integer."}, status=status.HTTP_400_BAD_REQUEST)
            if item.institution_id:
                conflict = seat_conflict(item.institution, seats)
                if conflict is not None:
                    return conflict
            if item.teacher_seats != seats:
                changes["teacher_seats"] = {"from": item.teacher_seats, "to": seats}
                item.teacher_seats = seats

        if "ends_at" in request.data:
            try:
                ends_at = parse_timestamp(request.data.get("ends_at"), default=None)
            except ValueError as exc:
                return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
            if ends_at and ends_at <= item.starts_at:
                return Response({"detail": "Subscription end must be after its start."}, status=status.HTTP_400_BAD_REQUEST)
            if item.ends_at != ends_at:
                changes["ends_at"] = {
                    "from": item.ends_at.isoformat() if item.ends_at else None,
                    "to": ends_at.isoformat() if ends_at else None,
                }
                item.ends_at = ends_at

        if "notes" in request.data:
            notes = str(request.data.get("notes", "")).strip()
            if item.notes != notes:
                changes["notes"] = {"from": item.notes, "to": notes}
                item.notes = notes

        # Updating an old record (including notes) can make it the current
        # seat policy because current selection orders by updated_at.
        if changes and item.institution_id and item.status in ACTIVE_SUBSCRIPTION_STATUSES:
            conflict = seat_conflict(item.institution, item.teacher_seats)
            if conflict is not None:
                return conflict

        if changes:
            item.managed_by = request.user
            item.save()
            record_admin_action(
                actor=request.user,
                action="subscription.updated",
                target_type="subscription",
                target_id=item.id,
                summary=f"Updated subscription for {item.institution or item.user}.",
                metadata={"changes": changes},
            )

        return Response(serialize_subscription(item))
