import re
from datetime import datetime, time, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import Count, Exists, F, OuterRef, Q, Subquery, Sum
from django.db.models.functions import Coalesce, Lower
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from authenticate.independent import limits_for, RECOVERY_DAYS
from authenticate.models import TeachingAccessRequest, TeachingEntitlement, User
from authenticate.email_verification import invalidate_email_challenge
from classrooms.models import Classroom, ClassMembership, Resource, ResourceAsset
from teaching.models import ClassMemory, TeachingSession

from .models import AdminAuditEvent, Institution, InstitutionAccessRequest, InstitutionMembership, Subscription, SupportCase
from .overview_analytics import overview_analytics
from .provider_directory import directory, matching_classes
from .services import record_admin_action
from .support_views import serialize_support_case


def teaching_enabled(user):
    entitlement = getattr(user, "teaching_entitlement", None)
    return bool(entitlement and entitlement.enabled)


def serialize_teaching_request(record):
    return {
        "id": str(record.id),
        "status": record.status,
        "is_extension": bool(getattr(getattr(record.user, "teaching_entitlement", None), "independent_plan", "")),
        "teaching_context": record.teaching_context,
        "subjects": record.subjects,
        "student_count": record.student_count,
        "phone": record.phone,
        "note": record.note,
        "requested_at": record.requested_at,
        "resolved_at": record.resolved_at,
        "user": {
            "id": str(record.user_id),
            "name": record.user.display_name,
            "email": record.user.email,
            "username": record.user.username,
            "is_active": record.user.is_active,
        },
    }


def serialize_audit_event(event):
    return {
        "id": str(event.id),
        "action": event.action,
        "target_type": event.target_type,
        "target_id": event.target_id,
        "summary": event.summary,
        "metadata": event.metadata,
        "created_at": event.created_at,
        "actor": {
            "id": str(event.actor_id),
            "name": event.actor.display_name,
            "email": event.actor.email,
        },
    }


def serialize_admin_user(user):
    created_class_count = getattr(user, "created_class_count", None)
    if created_class_count is None:
        created_class_count = user.created_classrooms.count()

    teaching_class_count = getattr(user, "teaching_class_count", None)
    if teaching_class_count is None:
        teaching_class_count = user.class_memberships.filter(
            role=ClassMembership.Role.TEACHER,
            status=ClassMembership.Status.ACTIVE,
        ).count()

    learning_class_count = getattr(user, "learning_class_count", None)
    if learning_class_count is None:
        learning_class_count = user.class_memberships.filter(
            role=ClassMembership.Role.STUDENT,
            status=ClassMembership.Status.ACTIVE,
        ).count()

    return {
        "id": str(user.id),
        "name": user.display_name,
        "email": user.email,
        "username": user.username,
        "is_active": user.is_active,
        "is_staff": user.is_staff,
        "is_superuser": user.is_superuser,
        "must_change_password": user.must_change_password,
        "teaching_enabled": teaching_enabled(user),
        "date_joined": user.date_joined,
        "last_login": user.last_login,
        "created_class_count": created_class_count,
        "teaching_class_count": teaching_class_count,
        "learning_class_count": learning_class_count,
    }


def admin_user_queryset():
    return User.objects.select_related("teaching_entitlement").annotate(
        created_class_count=Count("created_classrooms", distinct=True),
        teaching_class_count=Count(
            "class_memberships",
            filter=Q(
                class_memberships__role=ClassMembership.Role.TEACHER,
                class_memberships__status=ClassMembership.Status.ACTIVE,
            ),
            distinct=True,
        ),
        learning_class_count=Count(
            "class_memberships",
            filter=Q(
                class_memberships__role=ClassMembership.Role.STUDENT,
                class_memberships__status=ClassMembership.Status.ACTIVE,
            ),
            distinct=True,
        ),
    )


def serialize_admin_class(classroom):
    return {
        "id": str(classroom.id),
        "name": classroom.name,
        "subject": classroom.subject,
        "institution": classroom.institution,
        "organization_id": classroom.organization_id,
        "tutor_id": classroom.created_by_id,
        "class_code": classroom.class_code,
        "created_at": classroom.created_at,
        "operational_status": classroom.operational_status,
        "moderation_reason": classroom.moderation_reason,
        "moderated_at": classroom.moderated_at,
        "moderated_by": (
            {
                "id": str(classroom.moderated_by_id),
                "name": classroom.moderated_by.display_name,
                "email": classroom.moderated_by.email,
            }
            if classroom.moderated_by_id
            else None
        ),
        "created_by": {
            "id": str(classroom.created_by_id),
            "name": classroom.created_by.display_name,
            "email": classroom.created_by.email,
        },
        "student_count": classroom.student_count,
        "teacher_count": classroom.teacher_count,
        "resource_count": classroom.resource_count,
        "memory_count": classroom.memory_count,
        "session_count": classroom.session_count,
        "active_session_count": classroom.active_session_count,
        "latest_session_started_at": classroom.latest_session_started_at,
    }


def admin_class_queryset():
    # Independent counts avoid multiplying rosters by every resource, memory
    # and session when opening a large class.
    def related_count(model, **filters):
        totals = (model.objects.filter(classroom_id=OuterRef("pk"), **filters)
                  .order_by().values("classroom_id").annotate(n=Count("pk")).values("n"))
        return Coalesce(Subquery(totals), 0)

    latest = TeachingSession.objects.filter(classroom_id=OuterRef("pk")).order_by("-started_at")
    return Classroom.objects.select_related("created_by", "moderated_by").annotate(
        student_count=related_count(ClassMembership, role="student", status="active"),
        teacher_count=related_count(ClassMembership, role="teacher", status="active"),
        resource_count=related_count(Resource),
        memory_count=related_count(ClassMemory),
        session_count=related_count(TeachingSession),
        active_session_count=related_count(TeachingSession, status=TeachingSession.Status.ACTIVE),
        latest_session_started_at=Subquery(latest.values("started_at")[:1]),
    )


def weekly_activity(now):
    return overview_analytics(now)[1]


class AdminOverviewView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        now = timezone.now()
        open_sessions = TeachingSession.objects.filter(status=TeachingSession.Status.ACTIVE)
        portfolios, activity = overview_analytics(now)
        asset_bytes = ResourceAsset.objects.aggregate(total=Sum("size_bytes"))["total"] or 0
        recent_users = admin_user_queryset().order_by("-date_joined")[:5]
        recent_classes = admin_class_queryset().order_by("-created_at")[:5]
        active_sessions = (
            open_sessions.select_related("classroom", "started_by")
            .order_by("started_at", "id")[:10]
        )

        return Response(
            {
                "as_of": now,
                "activity": activity,
                "portfolios": portfolios,
                "totals": {
                    "pending_institution_requests": InstitutionAccessRequest.objects.filter(
                        status=InstitutionAccessRequest.Status.PENDING
                    ).count(),
                    "users": User.objects.count(),
                    "active_users": User.objects.filter(is_active=True).count(),
                    "staff_users": User.objects.filter(is_staff=True).count(),
                    "teaching_enabled": TeachingEntitlement.objects.filter(enabled=True).count(),
                    "pending_teaching_requests": TeachingAccessRequest.objects.filter(
                        status=TeachingAccessRequest.Status.PENDING
                    ).count(),
                    "open_support_cases": SupportCase.objects.exclude(
                        status=SupportCase.Status.RESOLVED
                    ).count(),
                    "audit_events": AdminAuditEvent.objects.count(),
                    "institutions": portfolios["institutions"]["providers"],
                    "active_subscriptions": Subscription.objects.filter(
                        status__in=[Subscription.Status.ACTIVE, Subscription.Status.TRIALING],
                    ).count(),
                    "classrooms": sum(group["classes"] for group in portfolios.values()),
                    "unique_students": ClassMembership.objects.filter(
                        role="student", status="active",
                    ).order_by().values("user_id").distinct().count(),
                    "active_studentships": sum(group["enrollments"] for group in portfolios.values()),
                    "active_sessions": sum(group["live"] for group in portfolios.values()),
                    "open_over_day": open_sessions.filter(started_at__lte=now - timedelta(days=1)).count(),
                    "resources": Resource.objects.count(),
                    "class_memories": ClassMemory.objects.count(),
                    "library_assets": ResourceAsset.objects.count(),
                    "asset_bytes": asset_bytes,
                },
                "recent_users": [serialize_admin_user(user) for user in recent_users],
                "recent_classes": [serialize_admin_class(item) for item in recent_classes],
                "active_sessions": [
                    {
                        "id": str(session.id),
                        "classroom_id": str(session.classroom_id),
                        "classroom_name": session.classroom.name,
                        "class_code": session.classroom.class_code,
                        "organization_id": session.classroom.organization_id,
                        "tutor_id": session.classroom.created_by_id,
                        "mode": session.mode,
                        "started_at": session.started_at,
                        "started_by": {
                            "id": str(session.started_by_id),
                            "name": session.started_by.display_name,
                            "email": session.started_by.email,
                        },
                    }
                    for session in active_sessions
                ],
            }
        )


class AdminUserListView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        queryset = User.objects.all()
        query = str(request.query_params.get("q", "")).strip()
        account_status = str(request.query_params.get("status", "all")).strip().lower()
        teaching = str(request.query_params.get("teaching", "all")).strip().lower()

        if query:
            queryset = queryset.filter(
                Q(display_name__icontains=query)
                | Q(email__icontains=query)
                | Q(username__icontains=query)
            )

        order = request.query_params.get("order", "newest")
        ordering = {
            "newest": "-date_joined", "oldest": "date_joined",
            "login": F("last_login").desc(nulls_last=True),
            "username": Lower("username"),
        }
        if (account_status not in ("all", "active", "inactive", "staff")
                or teaching not in ("all", "enabled", "disabled") or order not in ordering):
            return Response({"detail": "Invalid account filter."}, status=400)
        try:
            page = int(request.query_params.get("page", "1"))
            limit = int(request.query_params.get("limit", "200"))
        except ValueError:
            return Response({"detail": "Invalid page or limit."}, status=400)
        if page < 1 or not 1 <= limit <= 200:
            return Response({"detail": "Invalid page or limit."}, status=400)

        if teaching == "enabled":
            queryset = queryset.filter(teaching_entitlement__enabled=True)
        elif teaching == "disabled":
            queryset = queryset.filter(
                Q(teaching_entitlement__isnull=True) | Q(teaching_entitlement__enabled=False)
            )

        counts = queryset.aggregate(
            all=Count("pk"), active=Count("pk", filter=Q(is_active=True)),
            staff=Count("pk", filter=Q(is_staff=True)),
        )
        counts["inactive"] = counts["all"] - counts["active"]
        if account_status == "staff":
            queryset = queryset.filter(is_staff=True)
        elif account_status != "all":
            queryset = queryset.filter(is_active=account_status == "active")

        count = counts[account_status]
        page = min(page, max(1, (count + limit - 1) // limit))
        offset = (page - 1) * limit
        # Restrict membership and classroom aggregates to the requested page.
        sort = (ordering[order], "pk")
        ids = queryset.order_by(*sort).values("pk")[offset:offset + limit]
        records = admin_user_queryset().filter(pk__in=ids).order_by(*sort)
        return Response({
            "count": count, "counts": counts, "page": page, "limit": limit,
            "results": [serialize_admin_user(user) for user in records],
        })


class AdminUserDetailView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request, user_id):
        user = admin_user_queryset().filter(id=user_id).first()
        if not user:
            return Response({"detail": "Account not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(serialize_admin_user(user))

    @transaction.atomic
    def patch(self, request, user_id):
        if not isinstance(request.data, dict):
            return Response({"detail": "Invalid account update."}, status=400)
        # Acquire institution locks before user/entitlement writes, matching
        # board PIN claims and issuance. Include historical unrevoked PINs.
        from classroom_access.models import TeacherDailyPin
        from .models import InstitutionMembership
        access_change = any(key in request.data for key in ("is_active", "teaching_enabled"))
        for key in ("is_active", "teaching_enabled"):
            if key in request.data and not isinstance(request.data[key], bool):
                return Response({"detail": f"{key} must be true or false."},
                                status=status.HTTP_400_BAD_REQUEST)
        affected_institutions = []
        if access_change:
            affected_institutions = list(Institution.objects.select_for_update().filter(
                Q(pk__in=InstitutionMembership.objects.filter(user_id=user_id).values("institution_id"))
                | Q(pk__in=TeacherDailyPin.objects.filter(
                    teacher_id=user_id, revoked_at__isnull=True,
                ).values("institution_id"))
            ).order_by("pk"))
        # Do not lock the aggregate/nullable joins in admin_user_queryset.
        user = User.objects.select_for_update().filter(id=user_id).first()
        if not user:
            return Response({"detail": "Account not found."}, status=status.HTTP_404_NOT_FOUND)

        # Reject forbidden account changes before any identity or entitlement write.
        if request.data.get("is_active") is False and user.id == request.user.id:
            return Response({"detail": "You cannot deactivate your own admin account."},
                            status=status.HTTP_400_BAD_REQUEST)
        if user.is_staff and "is_active" in request.data and user.is_active != request.data["is_active"]:
            return Response({"detail": "Staff account activation must be changed through Django administration."},
                            status=status.HTTP_400_BAD_REQUEST)

        changes = {}

        identity_fields_requested = any(
            field in request.data for field in ("name", "email", "username")
        )
        if identity_fields_requested and user.is_staff:
            return Response(
                {"detail": "Staff identity fields must be changed through Django administration."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if "name" in request.data:
            name = str(request.data.get("name", "")).strip()
            if not name:
                return Response({"detail": "Name cannot be empty."}, status=status.HTTP_400_BAD_REQUEST)
            if len(name) > 150:
                return Response({"detail": "Name is too long."}, status=status.HTTP_400_BAD_REQUEST)
            if user.display_name != name:
                changes["name"] = {"from": user.display_name, "to": name}
                user.display_name = name

        if "email" in request.data:
            email = str(request.data.get("email", "") or "").strip().lower()
            if email and User.objects.filter(email__iexact=email).exclude(id=user.id).exists():
                return Response(
                    {"detail": "Another account already uses this email."},
                    status=status.HTTP_409_CONFLICT,
                )
            next_email = email or None
            if user.email != next_email:
                changes["email"] = {"from": user.email, "to": next_email}
                user.email = next_email

        if "username" in request.data:
            username = re.sub(
                r"[^a-zA-Z0-9_.-]+",
                "-",
                str(request.data.get("username", "")).strip(),
            ).strip("-_.")[:150]
            if not username:
                return Response({"detail": "Username cannot be empty."}, status=status.HTTP_400_BAD_REQUEST)
            if User.objects.filter(username__iexact=username).exclude(id=user.id).exists():
                return Response(
                    {"detail": "Another account already uses this username."},
                    status=status.HTTP_409_CONFLICT,
                )
            if user.username != username:
                changes["username"] = {"from": user.username, "to": username}
                user.username = username

        identity_update_fields = []
        if "name" in changes:
            identity_update_fields.append("display_name")
        if "email" in changes:
            identity_update_fields.append("email")
        if "username" in changes:
            identity_update_fields.append("username")
        if "email" in changes:
            user.rotate_account_credentials()
            identity_update_fields.append("account_credential_epoch")
            invalidate_email_challenge(user, address_replaced=True)
        if identity_update_fields:
            user.save(update_fields=identity_update_fields)

        if "teaching_enabled" in request.data:
            enabled = request.data.get("teaching_enabled")
            if not isinstance(enabled, bool):
                return Response(
                    {"detail": "teaching_enabled must be true or false."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            before_teaching = teaching_enabled(user)
            if enabled:
                entitlement, created = TeachingEntitlement.objects.get_or_create(user=user)
                if created or not entitlement.enabled:
                    entitlement.enabled_at = timezone.now()
                entitlement.enabled = True
                entitlement.granted_by = request.user
                entitlement.save(update_fields=["enabled", "enabled_at", "granted_by"])
                pending_request = TeachingAccessRequest.objects.filter(
                    user=user,
                    status=TeachingAccessRequest.Status.PENDING,
                ).first()
                if pending_request and not entitlement.independent_plan:
                    pending_request.status = TeachingAccessRequest.Status.APPROVED
                    pending_request.resolved_at = timezone.now()
                    pending_request.resolved_by = request.user
                    pending_request.save(update_fields=["status", "resolved_at", "resolved_by"])
            else:
                entitlement = TeachingEntitlement.objects.filter(user=user).first()
                if entitlement:
                    entitlement.enabled = False
                    entitlement.enabled_at = None
                    entitlement.granted_by = None
                    entitlement.save(update_fields=["enabled", "enabled_at", "granted_by"])

            if before_teaching != enabled:
                changes["teaching_enabled"] = {"from": before_teaching, "to": enabled}

        if "is_active" in request.data:
            is_active = request.data.get("is_active")
            if not isinstance(is_active, bool):
                return Response(
                    {"detail": "is_active must be true or false."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if user.id == request.user.id and not is_active:
                return Response(
                    {"detail": "You cannot deactivate your own admin account."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if user.is_staff and user.is_active != is_active:
                return Response(
                    {"detail": "Staff account activation must be changed through Django administration."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if user.is_active != is_active:
                before_active = user.is_active
                user.is_active = is_active
                user.rotate_account_credentials()
                user.save(update_fields=["is_active", "account_credential_epoch"])
                invalidate_email_challenge(user)
                changes["is_active"] = {"from": before_active, "to": is_active}

        # Do not automatically finish or erase an active board lesson. Revoke
        # all issued PIN generations; explicit staff recovery is separate.
        if (request.data.get("is_active") is False
                or request.data.get("teaching_enabled") is False):
            from uuid import uuid4
            user.board_credential_epoch = uuid4()
            user.save(update_fields=["board_credential_epoch"])
            from classroom_access.services import revoke_teacher_pins_for_membership_change
            for institution in affected_institutions:
                revoke_teacher_pins_for_membership_change(
                    institution=institution, teacher=user, actor=request.user,
                )

        if changes:
            changed_keys = set(changes)
            identity_keys = {"name", "email", "username"}
            access_keys = {"teaching_enabled", "is_active"}
            if changed_keys <= identity_keys:
                action = "user.identity.updated"
                summary = f"Updated identity for {user.display_name or user.email or user.username}."
            elif changed_keys <= access_keys:
                action = "user.access.updated"
                summary = f"Updated access for {user.display_name or user.email or user.username}."
            else:
                action = "user.updated"
                summary = f"Updated account {user.display_name or user.email or user.username}."

            record_admin_action(
                actor=request.user,
                action=action,
                target_type="user",
                target_id=user.id,
                summary=summary,
                metadata={"changes": changes},
            )

        refreshed = admin_user_queryset().get(id=user.id)
        return Response(serialize_admin_user(refreshed))


class AdminTeachingRequestListView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        request_status = str(request.query_params.get("status", "pending")).strip().lower()
        query = str(request.query_params.get("q", "")).strip()
        order = request.query_params.get("order", "newest")
        if request_status not in (*TeachingAccessRequest.Status.values, "all"):
            return Response({"detail": "Unknown teaching request status."}, status=400)
        if order not in ("oldest", "newest") or len(query) > 160:
            return Response({"detail": "Invalid request search or order."}, status=400)
        try:
            page = int(request.query_params.get("page", "1"))
            limit = int(request.query_params.get("limit", "200"))
        except ValueError:
            return Response({"detail": "Invalid page or limit."}, status=400)
        if page < 1 or not 1 <= limit <= 200:
            return Response({"detail": "Invalid page or limit."}, status=400)

        queryset = TeachingAccessRequest.objects.select_related("user__teaching_entitlement")
        if query:
            queryset = queryset.filter(
                Q(user__display_name__icontains=query)
                | Q(user__email__icontains=query)
                | Q(user__username__icontains=query)
                | Q(subjects__icontains=query)
                | Q(teaching_context__icontains=query)
            )
        counts = dict.fromkeys(TeachingAccessRequest.Status.values, 0)
        counts.update(queryset.order_by().values_list("status").annotate(total=Count("pk")))
        counts["all"] = sum(counts.values())
        if request_status != "all":
            queryset = queryset.filter(status=request_status)
        count = counts[request_status]
        page = min(page, max(1, (count + limit - 1) // limit))
        offset = (page - 1) * limit
        ordered = queryset.order_by("requested_at" if order == "oldest" else "-requested_at", "id")
        return Response({
            "count": count, "counts": counts, "page": page, "limit": limit,
            "results": [serialize_teaching_request(item) for item in ordered[offset:offset + limit]],
        })


class AdminTeachingRequestDetailView(APIView):
    permission_classes = [IsAdminUser]

    @transaction.atomic
    def patch(self, request, request_id):
        # Lock the account before the request, as in self-service and account moderation.
        applicant = TeachingAccessRequest.objects.filter(pk=request_id).values("user_id")
        User.objects.select_for_update().filter(pk__in=applicant).first()
        record = (
            TeachingAccessRequest.objects.select_for_update()
            .select_related("user")
            .filter(id=request_id)
            .first()
        )
        if not record:
            return Response(
                {"detail": "Teaching request not found."},
                status=status.HTTP_404_NOT_FOUND,
            )
        if record.status != TeachingAccessRequest.Status.PENDING:
            return Response(
                {"detail": "Only pending teaching requests can be resolved."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        decision = str(request.data.get("status", "")).strip().lower()
        if decision not in {
            TeachingAccessRequest.Status.APPROVED,
            TeachingAccessRequest.Status.DECLINED,
        }:
            return Response(
                {"detail": "Choose approved or declined."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if decision == TeachingAccessRequest.Status.APPROVED and not record.user.is_active:
            return Response(
                {"detail": "Reactivate this account before approving teaching access."},
                status=status.HTTP_409_CONFLICT,
            )

        entitlement = TeachingEntitlement.objects.filter(user=record.user).first()
        extending = bool(entitlement and entitlement.independent_plan)
        if extending and not entitlement.enabled and decision == TeachingAccessRequest.Status.APPROVED:
            return Response({"detail": "Teaching is paused for this account."}, status=409)

        record.status = decision
        record.resolved_at = timezone.now()
        record.resolved_by = request.user
        record.save(update_fields=["status", "resolved_at", "resolved_by"])

        if decision == TeachingAccessRequest.Status.APPROVED and extending:
            entitlement.independent_plan = "extended"
            entitlement.save(update_fields=["independent_plan"])
            days = limits_for("extended")["memory_days"]
            ClassMemory.objects.filter(
                session__started_by=record.user, classroom__organization__isnull=True,
                expires_at__gt=record.resolved_at - timedelta(days=RECOVERY_DAYS),
            ).update(expires_at=F("created_at") + timedelta(days=days))
        elif decision == TeachingAccessRequest.Status.APPROVED:
            entitlement, created = TeachingEntitlement.objects.get_or_create(user=record.user)
            if created or not entitlement.enabled:
                entitlement.enabled_at = timezone.now()
            entitlement.enabled = True
            entitlement.granted_by = request.user
            entitlement.save(update_fields=["enabled", "enabled_at", "granted_by"])

        record_admin_action(
            actor=request.user,
            action=f"teaching_request.{decision}",
            target_type="teaching_access_request",
            target_id=record.id,
            summary=f"{decision.title()} {'extended ' if extending else ''}teaching access for {record.user.display_name or record.user.email}.",
            metadata={"user_id": str(record.user_id)},
        )

        return Response(serialize_teaching_request(record))


class AdminSupportCaseListView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        case_status = str(request.query_params.get("status", "open")).strip().lower()
        query = str(request.query_params.get("q", "")).strip()
        owner = request.query_params.get("owner", "all")
        order = request.query_params.get("order", "newest")
        if case_status not in (*SupportCase.Status.values, "active", "all"):
            return Response({"detail": "Unknown support case status."}, status=400)
        if owner not in ("all", "mine", "unassigned") or len(query) > 160:
            return Response({"detail": "Invalid support case filter."}, status=400)
        ordering = {"newest": "-created_at", "oldest": "created_at", "updated": "-updated_at"}
        if order not in ordering:
            return Response({"detail": "Invalid support case order."}, status=400)
        try:
            page = int(request.query_params.get("page", "1"))
            limit = int(request.query_params.get("limit", "200"))
        except ValueError:
            return Response({"detail": "Invalid page or limit."}, status=400)
        if page < 1 or not 1 <= limit <= 200:
            return Response({"detail": "Invalid page or limit."}, status=400)

        queryset = SupportCase.objects.select_related("created_by", "classroom", "assigned_to")
        if owner == "mine":
            queryset = queryset.filter(assigned_to=request.user)
        elif owner == "unassigned":
            queryset = queryset.filter(assigned_to__isnull=True)
        if query:
            queryset = queryset.filter(
                Q(subject__icontains=query)
                | Q(message__icontains=query)
                | Q(created_by__display_name__icontains=query)
                | Q(created_by__email__icontains=query)
                | Q(classroom__name__icontains=query)
            )

        counts = dict.fromkeys(SupportCase.Status.values, 0)
        counts.update(queryset.order_by().values_list("status").annotate(total=Count("pk")))
        counts["all"] = sum(counts.values())
        counts["active"] = counts["all"] - counts["resolved"]
        if case_status == "active":
            queryset = queryset.exclude(status=SupportCase.Status.RESOLVED)
        elif case_status != "all":
            queryset = queryset.filter(status=case_status)
        count = counts[case_status]
        page = min(page, max(1, (count + limit - 1) // limit))
        offset = (page - 1) * limit
        return Response(
            {
                "count": count, "counts": counts, "page": page, "limit": limit,
                "results": [
                    {
                        **serialize_support_case(case),
                        "created_by": {
                            "id": str(case.created_by_id),
                            "name": case.created_by.display_name,
                            "email": case.created_by.email,
                        },
                    }
                    for case in queryset.order_by(ordering[order], "id")[offset:offset + limit]
                ],
            }
        )


class AdminSupportCaseDetailView(APIView):
    permission_classes = [IsAdminUser]

    @transaction.atomic
    def patch(self, request, case_id):
        case = SupportCase.objects.select_for_update().filter(id=case_id).first()
        if not case:
            return Response({"detail": "Support case not found."}, status=status.HTTP_404_NOT_FOUND)

        if "expected_updated_at" in request.data:
            try:
                expected = parse_datetime(str(request.data["expected_updated_at"]))
            except ValueError:
                expected = None
            if expected != case.updated_at:
                return Response(
                    {"detail": "This case changed. Refresh and review the latest details before saving."},
                    status=status.HTTP_409_CONFLICT,
                )

        next_status = str(request.data.get("status", case.status)).strip().lower()
        resolution_note = str(request.data.get("resolution_note", case.resolution_note or "")).strip()

        if next_status not in {choice for choice, _ in SupportCase.Status.choices}:
            return Response({"detail": "Choose a valid support status."}, status=status.HTTP_400_BAD_REQUEST)
        if len(resolution_note) > 5000:
            return Response({"detail": "Resolution note must be 5000 characters or fewer."}, status=status.HTTP_400_BAD_REQUEST)
        if next_status == SupportCase.Status.RESOLVED and not resolution_note:
            return Response(
                {"detail": "Add a resolution note before resolving the support case."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        before = {
            "status": case.status,
            "assigned_to": str(case.assigned_to_id) if case.assigned_to_id else None,
        }
        case.status = next_status
        case.resolution_note = resolution_note

        if next_status == SupportCase.Status.OPEN:
            case.assigned_to = None
            case.resolved_at = None
        elif next_status == SupportCase.Status.IN_PROGRESS:
            case.assigned_to = request.user
            case.resolved_at = None
        else:
            case.assigned_to = request.user
            case.resolved_at = timezone.now()

        case.save(
            update_fields=[
                "status",
                "resolution_note",
                "assigned_to",
                "resolved_at",
                "updated_at",
            ]
        )

        record_admin_action(
            actor=request.user,
            action="support_case.updated",
            target_type="support_case",
            target_id=case.id,
            summary=f"Updated support case: {case.subject}.",
            metadata={
                "before": before,
                "after": {
                    "status": case.status,
                    "assigned_to": str(case.assigned_to_id) if case.assigned_to_id else None,
                },
            },
        )

        return Response(
            {
                **serialize_support_case(case),
                "created_by": {
                    "id": str(case.created_by_id),
                    "name": case.created_by.display_name,
                    "email": case.created_by.email,
                },
            }
        )


class AdminAuditListView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        query = str(request.query_params.get("q", "")).strip()
        action = str(request.query_params.get("action", "")).strip()
        period = request.query_params.get("period", "all")
        if period not in ("all", "1", "7", "30"):
            return Response({"detail": "Invalid audit period."}, status=400)
        try:
            page = int(request.query_params.get("page", "1"))
            limit = int(request.query_params.get("limit", "300"))
        except ValueError:
            return Response({"detail": "Invalid page or limit."}, status=400)
        if page < 1 or not 1 <= limit <= 300:
            return Response({"detail": "Invalid page or limit."}, status=400)

        queryset = AdminAuditEvent.objects.select_related("actor").order_by("-created_at", "-pk")
        if period != "all":
            zone = ZoneInfo("Asia/Kathmandu")
            first = timezone.now().astimezone(zone).date() - timedelta(days=int(period) - 1)
            queryset = queryset.filter(created_at__gte=datetime.combine(first, time.min, tzinfo=zone))
        if query:
            try:
                event_id = Q(pk=UUID(query))
            except ValueError:
                event_id = Q()
            queryset = queryset.filter(
                Q(summary__icontains=query)
                | Q(action__icontains=query)
                | Q(actor__display_name__icontains=query)
                | Q(actor__email__icontains=query)
                | Q(target_id__icontains=query)
                | Q(target_type__icontains=query)
                | event_id
            )
        if action:
            queryset = queryset.filter(action=action)

        count = queryset.count()
        page = min(page, max(1, (count + limit - 1) // limit))
        offset = (page - 1) * limit
        return Response({
            "count": count, "page": page, "limit": limit,
            "actions": list(AdminAuditEvent.objects.order_by("action").values_list("action", flat=True).distinct()),
            "results": [serialize_audit_event(event) for event in queryset[offset:offset + limit]],
        }, headers={"Cache-Control": "private, no-store"})


class AdminClassListView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        selected = request.query_params.get("status", "all")
        order = request.query_params.get("order", "newest")
        orders = {"newest": "-created_at", "oldest": "created_at", "name": Lower("name")}
        if selected not in ("all", "live", *Classroom.OperationalStatus.values) or order not in orders:
            return Response({"detail": "Unknown class filter or order."}, status=400)
        try:
            page = int(request.query_params.get("page", "1"))
            limit = int(request.query_params.get("limit", "200"))
        except ValueError:
            return Response({"detail": "Invalid page or limit."}, status=400)
        if page < 1 or not 1 <= limit <= 200:
            return Response({"detail": "Invalid page or limit."}, status=400)

        params = request.query_params
        if "directory" in params:
            if (params["directory"] not in ("institutions", "tutors")
                    or params.get("focus", "all") not in ("all", "attention", "live", "suspended", "empty", "expiring")
                    or params.get("sort", "name") not in ("name", "classes", "live")):
                return Response({"detail": "Invalid directory filter."}, status=400)
            return Response(directory(params["directory"], params, page, limit))

        queryset = Classroom.objects.all()
        scope = None
        if "org" in params or "tutor" in params:
            org = "org" in params
            try:
                if org and "tutor" in params:
                    raise ValueError
                key = UUID(params["org" if org else "tutor"])
            except ValueError:
                return Response({"detail": "Invalid class scope."}, status=400)
            provider = (Institution if org else User).objects.filter(pk=key).first()
            if not provider:
                return Response({"detail": "Record not found."}, status=404)
            scope = {"id": str(key), "name": provider.name if org else str(provider)}
            queryset = (queryset.filter(organization_id=key) if org else
                        queryset.filter(organization_id=None, created_by_id=key))
        if "student" in params:
            try:
                student_id = UUID(params["student"])
            except ValueError:
                return Response({"detail": "Invalid student."}, status=400)
            enrollment = params.get("enrollment", "active")
            if "tutor" not in params or enrollment not in ClassMembership.Status.values:
                return Response({"detail": "Invalid tutor enrollment filter."}, status=400)
            queryset = queryset.filter(memberships__user_id=student_id, memberships__role="student",
                                       memberships__status=enrollment)
        if "member" in params or "unstaffed" in params:
            if "org" not in params:
                return Response({"detail": "Institution required."}, status=400)
            if "member" in params:
                try:
                    member_id = UUID(params["member"])
                except ValueError:
                    return Response({"detail": "Invalid member."}, status=400)
                member = InstitutionMembership.objects.filter(
                    pk=member_id, institution_id=key, active=True, role__in=["student", "teacher"],
                ).first()
                if not member:
                    return Response({"detail": "Member unavailable."}, status=404)
                queryset = queryset.filter(memberships__role=member.role, memberships__user_id=member.user_id,
                                           memberships__status="active")
            if "unstaffed" in params:
                assigned = ClassMembership.objects.filter(
                    classroom_id=OuterRef("pk"), status="active", role="teacher")
                queryset = queryset.filter(~Exists(assigned), operational_status="active")
        query = params.get("q", "").strip()
        if query:
            queryset = queryset.filter(matching_classes(query) | Q(institution__icontains=query)
                                       | Q(created_by__display_name__icontains=query)
                                       | Q(created_by__email__icontains=query))

        live = Exists(TeachingSession.objects.filter(
            classroom_id=OuterRef("pk"), status=TeachingSession.Status.ACTIVE,
        ))
        counts = queryset.aggregate(
            all=Count("pk"), live=Count("pk", filter=live),
            **{key: Count("pk", filter=Q(operational_status=key))
               for key in Classroom.OperationalStatus.values},
        )
        if selected == "live":
            queryset = queryset.filter(live)
        elif selected != "all":
            queryset = queryset.filter(operational_status=selected)

        count = counts[selected]
        page = min(page, max(1, (count + limit - 1) // limit))
        offset = (page - 1) * limit
        sort = (orders[order], "pk")
        ids = queryset.order_by(*sort).values("pk")[offset:offset + limit]
        records = list(admin_class_queryset().filter(pk__in=ids).order_by(*sort))
        assignments = {}
        for membership in ClassMembership.objects.filter(
            classroom_id__in=[item.pk for item in records], role="teacher", status="active",
        ).select_related("user").order_by("user__display_name", "user_id"):
            assignments.setdefault(membership.classroom_id, []).append(str(membership.user))
        return Response({
            "count": count, "counts": counts, "page": page, "limit": limit,
            "scope": scope,
            "results": [dict(serialize_admin_class(item), teachers=assignments.get(item.pk, []))
                        for item in records],
        })
