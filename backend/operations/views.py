from django.db.models import Count, Max, Q, Sum
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from authenticate.models import TeachingAccessRequest, TeachingEntitlement, User
from classrooms.models import Classroom, ClassMembership, Resource, ResourceAsset
from teaching.models import ClassMemory, TeachingSession


def teaching_enabled(user):
    entitlement = getattr(user, "teaching_entitlement", None)
    return bool(entitlement and entitlement.enabled)


def serialize_teaching_request(record):
    return {
        "id": str(record.id),
        "status": record.status,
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
        "class_code": classroom.class_code,
        "created_at": classroom.created_at,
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
    return Classroom.objects.select_related("created_by").annotate(
        student_count=Count(
            "memberships",
            filter=Q(
                memberships__role=ClassMembership.Role.STUDENT,
                memberships__status=ClassMembership.Status.ACTIVE,
            ),
            distinct=True,
        ),
        teacher_count=Count(
            "memberships",
            filter=Q(
                memberships__role=ClassMembership.Role.TEACHER,
                memberships__status=ClassMembership.Status.ACTIVE,
            ),
            distinct=True,
        ),
        resource_count=Count("resources", distinct=True),
        memory_count=Count("class_memories", distinct=True),
        session_count=Count("teaching_sessions", distinct=True),
        active_session_count=Count(
            "teaching_sessions",
            filter=Q(teaching_sessions__status=TeachingSession.Status.ACTIVE),
            distinct=True,
        ),
        latest_session_started_at=Max("teaching_sessions__started_at"),
    )


class AdminOverviewView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        asset_bytes = ResourceAsset.objects.aggregate(total=Sum("size_bytes"))["total"] or 0
        recent_users = admin_user_queryset().order_by("-date_joined")[:5]
        recent_classes = admin_class_queryset().order_by("-created_at")[:5]
        active_sessions = (
            TeachingSession.objects.filter(status=TeachingSession.Status.ACTIVE)
            .select_related("classroom", "started_by")
            .order_by("-started_at")[:10]
        )

        return Response(
            {
                "totals": {
                    "users": User.objects.count(),
                    "active_users": User.objects.filter(is_active=True).count(),
                    "staff_users": User.objects.filter(is_staff=True).count(),
                    "teaching_enabled": TeachingEntitlement.objects.filter(enabled=True).count(),
                    "pending_teaching_requests": TeachingAccessRequest.objects.filter(
                        status=TeachingAccessRequest.Status.PENDING
                    ).count(),
                    "classrooms": Classroom.objects.count(),
                    "active_studentships": ClassMembership.objects.filter(
                        role=ClassMembership.Role.STUDENT,
                        status=ClassMembership.Status.ACTIVE,
                    ).count(),
                    "active_sessions": TeachingSession.objects.filter(
                        status=TeachingSession.Status.ACTIVE
                    ).count(),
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
        queryset = admin_user_queryset().order_by("-date_joined")
        query = str(request.query_params.get("q", "")).strip()
        account_status = str(request.query_params.get("status", "all")).strip().lower()
        teaching = str(request.query_params.get("teaching", "all")).strip().lower()

        if query:
            queryset = queryset.filter(
                Q(display_name__icontains=query)
                | Q(email__icontains=query)
                | Q(username__icontains=query)
            )

        if account_status == "active":
            queryset = queryset.filter(is_active=True)
        elif account_status == "inactive":
            queryset = queryset.filter(is_active=False)

        if teaching == "enabled":
            queryset = queryset.filter(teaching_entitlement__enabled=True)
        elif teaching == "disabled":
            queryset = queryset.filter(
                Q(teaching_entitlement__isnull=True) | Q(teaching_entitlement__enabled=False)
            )

        count = queryset.count()
        return Response(
            {
                "count": count,
                "results": [serialize_admin_user(user) for user in queryset[:200]],
            }
        )


class AdminUserDetailView(APIView):
    permission_classes = [IsAdminUser]

    def patch(self, request, user_id):
        user = admin_user_queryset().filter(id=user_id).first()
        if not user:
            return Response({"detail": "Account not found."}, status=status.HTTP_404_NOT_FOUND)

        if "teaching_enabled" in request.data:
            enabled = request.data.get("teaching_enabled")
            if not isinstance(enabled, bool):
                return Response(
                    {"detail": "teaching_enabled must be true or false."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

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
                if pending_request:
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
                user.is_active = is_active
                user.save(update_fields=["is_active"])

        refreshed = admin_user_queryset().get(id=user.id)
        return Response(serialize_admin_user(refreshed))


class AdminTeachingRequestListView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        request_status = str(request.query_params.get("status", "pending")).strip().lower()
        queryset = TeachingAccessRequest.objects.select_related("user").order_by("-requested_at")

        valid_statuses = {
            TeachingAccessRequest.Status.PENDING,
            TeachingAccessRequest.Status.APPROVED,
            TeachingAccessRequest.Status.DECLINED,
        }
        if request_status in valid_statuses:
            queryset = queryset.filter(status=request_status)
        elif request_status != "all":
            return Response(
                {"detail": "Unknown teaching request status."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            {
                "count": queryset.count(),
                "results": [serialize_teaching_request(item) for item in queryset[:200]],
            }
        )


class AdminTeachingRequestDetailView(APIView):
    permission_classes = [IsAdminUser]

    def patch(self, request, request_id):
        record = TeachingAccessRequest.objects.select_related("user").filter(id=request_id).first()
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

        record.status = decision
        record.resolved_at = timezone.now()
        record.resolved_by = request.user
        record.save(update_fields=["status", "resolved_at", "resolved_by"])

        if decision == TeachingAccessRequest.Status.APPROVED:
            entitlement, created = TeachingEntitlement.objects.get_or_create(user=record.user)
            if created or not entitlement.enabled:
                entitlement.enabled_at = timezone.now()
            entitlement.enabled = True
            entitlement.granted_by = request.user
            entitlement.save(update_fields=["enabled", "enabled_at", "granted_by"])

        return Response(serialize_teaching_request(record))


class AdminClassListView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        queryset = admin_class_queryset().order_by("-created_at")
        query = str(request.query_params.get("q", "")).strip()

        if query:
            queryset = queryset.filter(
                Q(name__icontains=query)
                | Q(subject__icontains=query)
                | Q(institution__icontains=query)
                | Q(class_code__icontains=query)
                | Q(created_by__display_name__icontains=query)
                | Q(created_by__email__icontains=query)
            )

        count = queryset.count()
        return Response(
            {
                "count": count,
                "results": [serialize_admin_class(item) for item in queryset[:200]],
            }
        )
