import logging
import re
import zipfile

from django.db import IntegrityError, transaction
from django.db.models import Count, OuterRef, Prefetch, Q, Subquery
from django.db.models.deletion import ProtectedError
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.response import Response
from rest_framework.views import APIView

from authenticate.presentation import teacher_label
from authenticate.access import has_teaching_entitlement, can_create_personal_class
from authenticate.models import TeachingEntitlement, User
from operations.models import InstitutionMembership
from .access import active_membership, active_teacher_membership, accessible_teacher_classroom_ids, classroom_accepts_changes, valid_resource_asset_provenance, valid_resource_asset_provenance_q, institution_member_allowed, institution_role_allows_class_role
from .models import Classroom, ClassAnnouncement, ClassJoinRequest, ClassMembership, Resource, ResourceAsset
from .external_links import safe_external_http_url
from .memory_references import resource_in_committed_snapshot
from .private_responses import PrivateClassroomResponseMixin
from .private_storage import STORAGE_READ_ERRORS, open_file_response, storage_read_failure, safe_asset_delivery, material_registration
from .previews import pptx_media_bytes, resource_preview_manifest
from .storage_usage import create_asset_with_budget, original_upload_usage
from .serializers import (
    AddMembershipSerializer,
    ClassroomSerializer,
    JoinRequestSerializer,
    MembershipSerializer,
    ResourceAssetSerializer,
    ResourceSerializer,
)


def resource_read_allowed(membership, resource, *, allow_live_present_only=False):
    if not membership or not valid_resource_asset_provenance(resource):
        # Class-visible is not permission to read an asset uploaded by a
        # different user than the one who shared this classroom Resource.
        return False
    # Teachers may read ONLY material they uploaded. A "class-visible" flag
    # grants STUDENTS access, not the other teachers assigned to this class.
    # Apply this before the student sharing rules to protect direct URLs too.
    if membership.role == ClassMembership.Role.TEACHER:
        if resource.uploaded_by_id != membership.user_id:
            return False
        if resource.kind == Resource.Kind.LINK:
            return not resource.asset_id
        # Old Resource rows can exist without a My Library asset. They are
        # not usable uploads and must never appear as personal teaching files.
        return bool(
            resource.asset_id
            and resource.asset.uploaded_by_id == membership.user_id
        )
    if membership.role != ClassMembership.Role.STUDENT:
        return False
    if resource.visibility == Resource.Visibility.CLASS_VISIBLE:
        return True
    if (
        allow_live_present_only
        and resource.visibility == Resource.Visibility.PRESENT_ONLY
    ):
        from teaching.models import TeachingSession

        sessions = TeachingSession.objects.filter(
            classroom=resource.classroom,
            status=TeachingSession.Status.ACTIVE,
        ).only("current_stage")
        return any(
            isinstance(session.current_stage, dict)
            and session.current_stage.get("mode") == "resource"
            and (
                str(session.current_stage["resource"].get("id", ""))
                if isinstance(session.current_stage.get("resource"), dict)
                else str(session.current_stage.get("resource_id", ""))
            ) == str(resource.id)
            for session in sessions
        )
    return False


def class_write_blocked(classroom):
    if classroom_accepts_changes(classroom):
        return None
    return Response(
        {"detail": f"This class is {classroom.operational_status} and cannot be changed."},
        status=status.HTTP_409_CONFLICT,
    )


def normalize_class_code(value):
    return re.sub(r"[^A-Z0-9]", "", str(value or "").upper())[:12]


class ClassListCreateView(PrivateClassroomResponseMixin, APIView):
    def get(self, request):
        # The dashboard is loaded on every refresh. Use one database query
        # rather than extra role/count queries for every teaching or joined
        # class in ClassroomSerializer (2N+1, even on small class lists).
        membership_role = ClassMembership.objects.filter(
            classroom_id=OuterRef("pk"),
            user=request.user,
            status=ClassMembership.Status.ACTIVE,
        ).values("role")[:1]
        classrooms = (
            Classroom.objects
            .annotate(_current_membership_role=Subquery(membership_role))
            .filter(_current_membership_role__isnull=False)
            .exclude(operational_status=Classroom.OperationalStatus.ARCHIVED)
            .select_related("created_by", "organization")
            .annotate(_active_student_count=Count(
                "memberships",
                filter=Q(
                    memberships__role=ClassMembership.Role.STUDENT,
                    memberships__status=ClassMembership.Status.ACTIVE,
                ),
                distinct=True,
            ))
        )
        # Class membership by itself is insufficient for institution classes:
        # the person must still be active in the matching institution role.
        org_roles = dict(InstitutionMembership.objects.filter(
            user=request.user, active=True, institution__active=True,
        ).values_list("institution_id", "role"))
        teaching_enabled = has_teaching_entitlement(request.user)
        visible_classes = [
            item for item in classrooms
            if not item.organization_id or (
                institution_role_allows_class_role(
                    org_roles.get(item.organization_id), item._current_membership_role,
                )
                and (item._current_membership_role != ClassMembership.Role.TEACHER or teaching_enabled)
            )
        ]
        # Fetch only the teacher columns needed for the response: instantiating
        # full membership/user models per class wastes memory on large lists.
        # Scope the three bulk lookups to institution classes already visible.
        organization_classes = [item for item in visible_classes if item.organization_id]
        teacher_names = {}
        if organization_classes:
            class_organizations = {
                classroom.id: classroom.organization_id
                for classroom in organization_classes
            }
            assignments = list(ClassMembership.objects.filter(
                classroom_id__in=class_organizations,
                role=ClassMembership.Role.TEACHER,
                status=ClassMembership.Status.ACTIVE,
            ).order_by("joined_at").values_list(
                "classroom_id", "user_id", "user__display_name",
            ))
            teacher_ids = {user_id for _, user_id, _ in assignments}
            if teacher_ids:
                assigned_roles = {
                    (organization_id, user_id): role
                    for organization_id, user_id, role in InstitutionMembership.objects.filter(
                        institution_id__in=set(class_organizations.values()),
                        user_id__in=teacher_ids, active=True,
                    ).values_list("institution_id", "user_id", "role")
                }
                entitled_ids = set(TeachingEntitlement.objects.filter(
                    user_id__in=teacher_ids, enabled=True,
                ).values_list("user_id", flat=True))
                for classroom_id, user_id, display_name in assignments:
                    if (user_id in entitled_ids and institution_role_allows_class_role(
                        assigned_roles.get((class_organizations[classroom_id], user_id)),
                        ClassMembership.Role.TEACHER,
                    )):
                        teacher_names.setdefault(classroom_id, []).append(
                            teacher_label(display_name)
                        )
            teacher_names = {
                classroom_id: ", ".join(names)
                for classroom_id, names in teacher_names.items()
            }
        return Response(
            ClassroomSerializer(
                visible_classes, many=True, context={
                    "request": request,
                    "institution_teacher_names": teacher_names,
                },
            ).data
        )

    @transaction.atomic
    def post(self, request):
        if not can_create_personal_class(request.user):
            return Response(
                {"detail": "Personal class creation requires independent teaching access. Institution teachers use their assigned institution classes."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = ClassroomSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        classroom = serializer.save(created_by=request.user)
        ClassMembership.objects.create(
            classroom=classroom,
            user=request.user,
            role=ClassMembership.Role.TEACHER,
            status=ClassMembership.Status.ACTIVE,
        )
        return Response(
            ClassroomSerializer(
                classroom,
                context={"request": request},
            ).data,
            status=status.HTTP_201_CREATED,
        )


class ClassLookupView(PrivateClassroomResponseMixin, APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "class_lookup"

    def get(self, request):
        code = normalize_class_code(request.query_params.get("code"))
        if not code:
            return Response(
                {"detail": "Class code is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        classroom = get_object_or_404(
            Classroom.objects.select_related("created_by"),
            class_code=code,
            operational_status=Classroom.OperationalStatus.ACTIVE,
            organization__isnull=True,
        )
        # Join-code preview only needs identity, name, subject and the
        # presented code. Do not disclose roster size, teacher identifiers,
        # institution details, schedule or role before membership approval.
        return Response({
            "id": str(classroom.id),
            "name": classroom.name,
            "subject": classroom.subject,
            "class_code": classroom.class_code,
        })



class ClassAnnouncementListCreateView(PrivateClassroomResponseMixin, APIView):
    """Latest class post; append-only history so posting never rewrites the past."""

    @staticmethod
    def serialize(item):
        return {
            "id": str(item.id),
            "class_id": str(item.classroom_id),
            "text": item.text,
            "posted_by": str(item.posted_by_id),
            "posted_by_name": teacher_label(item.posted_by.display_name),
            "created_at": item.created_at,
        }

    def get(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        if not active_membership(request.user, classroom):
            return Response(status=status.HTTP_403_FORBIDDEN)
        latest = (ClassAnnouncement.objects.filter(classroom=classroom)
                  .select_related("posted_by").first())
        return Response({"announcement": self.serialize(latest) if latest else None})

    @transaction.atomic
    def post(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        if (not has_teaching_entitlement(request.user)
                or not active_teacher_membership(request.user, classroom)):
            return Response(status=status.HTTP_403_FORBIDDEN)
        blocked = class_write_blocked(classroom)
        if blocked:
            return blocked
        value = request.data.get("text")
        if not isinstance(value, str) or not value.strip() or len(value.strip()) > 280:
            return Response(
                {"detail": "Announcement must have 1 to 280 characters."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        post = ClassAnnouncement.objects.create(
            classroom=classroom, posted_by=request.user, text=value.strip(),
        )
        return Response(self.serialize(post), status=status.HTTP_201_CREATED)


class ClassDetailView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, class_id):
        classroom = get_object_or_404(
            Classroom.objects.select_related("created_by"),
            id=class_id,
        )
        if not active_membership(request.user, classroom):
            return Response(status=status.HTTP_403_FORBIDDEN)
        return Response(
            ClassroomSerializer(
                classroom,
                context={"request": request},
            ).data
        )


class MembershipListCreateView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        if not active_teacher_membership(request.user, classroom):
            return Response(status=status.HTTP_403_FORBIDDEN)
        memberships = classroom.memberships.select_related("user").all()
        return Response(MembershipSerializer(memberships, many=True).data)

    @transaction.atomic
    def post(self, request, class_id):
        classroom = get_object_or_404(Classroom.objects.select_for_update(), id=class_id)
        if (not has_teaching_entitlement(request.user)
                or not active_teacher_membership(request.user, classroom)):
            return Response(status=status.HTTP_403_FORBIDDEN)
        blocked = class_write_blocked(classroom)
        if blocked:
            return blocked

        if classroom.organization_id:
            return Response({"detail": "Institution coordinators manage class assignments."},
                            status=status.HTTP_403_FORBIDDEN)
        serializer = AddMembershipSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        matches = list(User.objects.filter(
            email__iexact=serializer.validated_data["email"], is_active=True,
        ).order_by("pk")[:2])
        if len(matches) != 1:
            return Response({"detail": "Choose a unique, active account."},
                            status=status.HTTP_409_CONFLICT)
        user = matches[0]
        desired_role = serializer.validated_data["role"]
        previous = ClassMembership.objects.filter(classroom=classroom, user=user).first()
        if user.pk == classroom.created_by_id and desired_role != ClassMembership.Role.TEACHER:
            return Response({"detail": "The class creator must remain a teacher."},
                            status=status.HTTP_403_FORBIDDEN)
        if (request.user.pk != classroom.created_by_id
                and (desired_role == ClassMembership.Role.TEACHER
                     or (previous and previous.role == ClassMembership.Role.TEACHER))):
            return Response({"detail": "Only the class creator manages teacher roles."},
                            status=status.HTTP_403_FORBIDDEN)
        if previous and previous.role == ClassMembership.Role.TEACHER and desired_role != previous.role:
            from teaching.models import TeachingSession
            if TeachingSession.objects.filter(
                classroom=classroom, started_by=user, status=TeachingSession.Status.ACTIVE,
            ).exists():
                return Response({"detail": "Finish this teacher's active lesson before changing their role."},
                                status=status.HTTP_409_CONFLICT)
        if not institution_member_allowed(classroom, user, serializer.validated_data["role"]):
            return Response({"detail": "Assign an active member of this institution with the same role."},
                            status=status.HTTP_403_FORBIDDEN)
        if serializer.validated_data["role"] == ClassMembership.Role.TEACHER and not has_teaching_entitlement(user):
            return Response({"detail": "This teacher requires teaching access."},
                            status=status.HTTP_403_FORBIDDEN)
        membership, created = ClassMembership.objects.get_or_create(
            classroom=classroom,
            user=user,
            defaults={
                "role": serializer.validated_data["role"],
                "status": ClassMembership.Status.ACTIVE,
            },
        )
        if not created:
            membership.role = serializer.validated_data["role"]
            membership.status = ClassMembership.Status.ACTIVE
            membership.save(update_fields=["role", "status"])

        ClassJoinRequest.objects.filter(
            classroom=classroom,
            user=user,
            status=ClassJoinRequest.Status.PENDING,
        ).update(
            status=ClassJoinRequest.Status.APPROVED,
            resolved_at=timezone.now(),
            resolved_by=request.user,
        )

        return Response(
            MembershipSerializer(membership).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class MembershipDetailView(PrivateClassroomResponseMixin, APIView):
    @transaction.atomic
    def delete(self, request, class_id, membership_id):
        classroom = get_object_or_404(Classroom.objects.select_for_update(), id=class_id)
        if (not has_teaching_entitlement(request.user)
                or not active_teacher_membership(request.user, classroom)):
            return Response(status=status.HTTP_403_FORBIDDEN)
        blocked = class_write_blocked(classroom)
        if blocked:
            return blocked

        if classroom.organization_id:
            return Response({"detail": "Institution coordinators manage class assignments."},
                            status=status.HTTP_403_FORBIDDEN)
        membership = get_object_or_404(
            ClassMembership,
            id=membership_id,
            classroom=classroom,
        )
        if membership.user_id == classroom.created_by_id:
            return Response(
                {"detail": "The class creator cannot be removed from the class."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if membership.role == ClassMembership.Role.TEACHER and request.user.pk != classroom.created_by_id:
            return Response({"detail": "Only the class creator manages teacher roles."},
                            status=status.HTTP_403_FORBIDDEN)
        if membership.role == ClassMembership.Role.TEACHER:
            from teaching.models import TeachingSession
            if TeachingSession.objects.filter(
                classroom=classroom, started_by_id=membership.user_id,
                status=TeachingSession.Status.ACTIVE,
            ).exists():
                return Response({"detail": "Finish this teacher's active lesson before removing access."},
                                status=status.HTTP_409_CONFLICT)
        membership.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ClassJoinRequestListCreateView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        if not active_teacher_membership(request.user, classroom):
            return Response(status=status.HTTP_403_FORBIDDEN)

        requests = classroom.join_requests.filter(
            status=ClassJoinRequest.Status.PENDING,
        ).select_related("user")
        return Response(JoinRequestSerializer(requests, many=True).data)

    @transaction.atomic
    def post(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        blocked = class_write_blocked(classroom)
        if blocked:
            return blocked
        if classroom.organization_id:
            return Response({"detail": "An institution coordinator must enroll you in this class."},
                            status=status.HTTP_403_FORBIDDEN)
        membership = active_membership(request.user, classroom)
        if membership:
            return Response(
                {
                    "detail": "You already belong to this class.",
                    "already_enrolled": True,
                    "membership_role": membership.role,
                },
                status=status.HTTP_200_OK,
            )

        existing_membership = ClassMembership.objects.filter(
            classroom=classroom, user=request.user,
        ).only("status").first()
        if existing_membership and existing_membership.status == ClassMembership.Status.PAUSED:
            return Response(
                {"detail": "Your class membership is paused. Contact your teacher.",
                 "request_status": "paused"},
                status=status.HTTP_409_CONFLICT,
            )

        method = str(request.data.get("method", "Class code")).strip()[:40] or "Class code"
        join_request = ClassJoinRequest.objects.filter(
            classroom=classroom,
            user=request.user,
        ).first()
        already_requested = bool(
            join_request and join_request.status == ClassJoinRequest.Status.PENDING
        )
        # A declined applicant must explicitly choose to request again;
        # otherwise viewing an invite must not silently revive that request.
        if (join_request and join_request.status == ClassJoinRequest.Status.DECLINED
                and request.data.get("retry_declined") is not True):
            return Response(
                {"detail": "Your request was declined. You can choose to request again.",
                 "request_status": ClassJoinRequest.Status.DECLINED},
                status=status.HTTP_409_CONFLICT,
            )
        if join_request and join_request.status == ClassJoinRequest.Status.APPROVED:
            return Response(
                {"detail": "The request was already approved. Refresh your class membership.",
                 "request_status": ClassJoinRequest.Status.APPROVED},
                status=status.HTTP_409_CONFLICT,
            )

        if join_request:
            join_request.method = method
            join_request.status = ClassJoinRequest.Status.PENDING
            join_request.resolved_at = None
            join_request.resolved_by = None
            join_request.save(
                update_fields=[
                    "method",
                    "status",
                    "resolved_at",
                    "resolved_by",
                ]
            )
            created = False
        else:
            join_request = ClassJoinRequest.objects.create(
                classroom=classroom,
                user=request.user,
                method=method,
            )
            created = True

        payload = dict(JoinRequestSerializer(join_request).data)
        payload["already_requested"] = already_requested
        return Response(
            payload,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class MyClassJoinRequestsListView(PrivateClassroomResponseMixin, APIView):
    """Current user's personal-class requests, never another applicant's queue.

    Keep the payload small and explicitly cap list length. A pending request
    is NOT class membership; only the normal class directory confirms access.
    """

    def get(self, request):
        member_status = ClassMembership.objects.filter(
            classroom_id=OuterRef("classroom_id"),
            user=request.user,
        ).values("status")[:1]
        requests = (
            ClassJoinRequest.objects.filter(
                user=request.user, classroom__organization__isnull=True,
            )
            .select_related("classroom")
            .annotate(_member_status=Subquery(member_status))
            .order_by("-requested_at")[:50]
        )
        records = []
        for item in requests:
            effective_status = item.status
            if item._member_status == ClassMembership.Status.PAUSED:
                effective_status = "paused"
            elif item._member_status == ClassMembership.Status.ACTIVE:
                effective_status = "approved"
            records.append({
                "id": str(item.id),
                "class_id": str(item.classroom_id),
                "class_name": item.classroom.name,
                "class_subject": item.classroom.subject,
                "class_code": item.classroom.class_code,
                "class_status": item.classroom.operational_status,
                "status": effective_status,
                "requested_at": item.requested_at,
                "resolved_at": item.resolved_at,
            })
        return Response(records)


class MyClassJoinRequestView(PrivateClassroomResponseMixin, APIView):
    """Current user's join state, never the teacher's request queue."""

    def get(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        membership = ClassMembership.objects.filter(
            classroom=classroom, user=request.user,
        ).only("role", "status").first()
        if membership and membership.status == ClassMembership.Status.ACTIVE:
            return Response({
                "status": "approved",
                "membership_role": membership.role,
            })
        if membership and membership.status == ClassMembership.Status.PAUSED:
            return Response({"status": "paused"})

        join_request = ClassJoinRequest.objects.filter(
            classroom=classroom, user=request.user,
        ).only("status", "requested_at", "resolved_at").first()
        if not join_request:
            return Response({"status": "none"})
        return Response({
            "status": join_request.status,
            "requested_at": join_request.requested_at,
            "resolved_at": join_request.resolved_at,
        })


class ApproveClassJoinRequestView(PrivateClassroomResponseMixin, APIView):
    @transaction.atomic
    def post(self, request, class_id, request_id):
        classroom = get_object_or_404(Classroom.objects.select_for_update(), id=class_id)
        if (not has_teaching_entitlement(request.user)
                or not active_teacher_membership(request.user, classroom)):
            return Response(status=status.HTTP_403_FORBIDDEN)
        blocked = class_write_blocked(classroom)
        if blocked:
            return blocked

        if classroom.organization_id:
            return Response({"detail": "Institution coordinators manage class assignments."},
                            status=status.HTTP_403_FORBIDDEN)
        join_request = get_object_or_404(
            ClassJoinRequest.objects.select_related("user"),
            id=request_id,
            classroom=classroom,
            status=ClassJoinRequest.Status.PENDING,
        )
        if not institution_member_allowed(classroom, join_request.user, ClassMembership.Role.STUDENT):
            return Response({"detail": "This person is not an active institution student."},
                            status=status.HTTP_403_FORBIDDEN)
        # A stale student application is never authority to overwrite a teacher.
        if (join_request.user_id == classroom.created_by_id
                or ClassMembership.objects.filter(
                    classroom=classroom, user=join_request.user,
                    role=ClassMembership.Role.TEACHER,
                ).exists()):
            return Response({"detail": "This account already has a teacher role."},
                            status=status.HTTP_409_CONFLICT)
        membership, _ = ClassMembership.objects.update_or_create(
            classroom=classroom,
            user=join_request.user,
            defaults={
                "role": ClassMembership.Role.STUDENT,
                "status": ClassMembership.Status.ACTIVE,
            },
        )
        join_request.status = ClassJoinRequest.Status.APPROVED
        join_request.resolved_at = timezone.now()
        join_request.resolved_by = request.user
        join_request.save(
            update_fields=["status", "resolved_at", "resolved_by"]
        )
        return Response(MembershipSerializer(membership).data)


class DeclineClassJoinRequestView(PrivateClassroomResponseMixin, APIView):
    @transaction.atomic
    def post(self, request, class_id, request_id):
        classroom = get_object_or_404(Classroom.objects.select_for_update(), id=class_id)
        if (not has_teaching_entitlement(request.user)
                or not active_teacher_membership(request.user, classroom)):
            return Response(status=status.HTTP_403_FORBIDDEN)
        blocked = class_write_blocked(classroom)
        if blocked:
            return blocked

        if classroom.organization_id:
            return Response({"detail": "Institution coordinators manage class assignments."},
                            status=status.HTTP_403_FORBIDDEN)
        join_request = get_object_or_404(
            ClassJoinRequest,
            id=request_id,
            classroom=classroom,
            status=ClassJoinRequest.Status.PENDING,
        )
        join_request.status = ClassJoinRequest.Status.DECLINED
        join_request.resolved_at = timezone.now()
        join_request.resolved_by = request.user
        join_request.save(
            update_fields=["status", "resolved_at", "resolved_by"]
        )
        return Response(JoinRequestSerializer(join_request).data)


class ResourceListCreateView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        membership = active_membership(request.user, classroom)
        if not membership:
            return Response(status=status.HTTP_403_FORBIDDEN)

        resources = classroom.resources.select_related("asset").all()
        if membership.role == ClassMembership.Role.TEACHER:
            # Upload ownership is represented in BOTH tables. Historically
            # some classroom Resource rows were not linked to a Library asset;
            # don't include those ghost files or another user's assets.
            resources = resources.filter(uploaded_by=request.user).filter(
                Q(kind=Resource.Kind.LINK, asset__isnull=True)
                | (~Q(kind=Resource.Kind.LINK) & Q(asset__uploaded_by=request.user))
            )
        else:
            resources = resources.filter(
                visibility=Resource.Visibility.CLASS_VISIBLE,
            ).filter(valid_resource_asset_provenance_q())

        return Response(ResourceSerializer(resources, many=True).data)

    @transaction.atomic
    def post(self, request, class_id):
        classroom = get_object_or_404(Classroom.objects.select_for_update(), id=class_id)
        if not active_teacher_membership(request.user, classroom):
            return Response(status=status.HTTP_403_FORBIDDEN)
        blocked = class_write_blocked(classroom)
        if blocked:
            return blocked

        serializer = ResourceSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)

        asset = serializer.validated_data.get("asset")
        existing = (
            classroom.resources.filter(asset=asset).select_related("asset").first()
            if asset
            else None
        )
        if existing:
            if existing.uploaded_by_id != request.user.id:
                return Response(status=status.HTTP_403_FORBIDDEN)
            serializer = ResourceSerializer(
                existing,
                data=request.data,
                partial=True,
                context={"request": request},
            )
            serializer.is_valid(raise_exception=True)
            resource = serializer.save()
            response_status = status.HTTP_200_OK
        else:
            resource = serializer.save(classroom=classroom, uploaded_by=request.user)
            response_status = status.HTTP_201_CREATED

        return Response(
            ResourceSerializer(
                resource,
                context={"request": request},
            ).data,
            status=response_status,
        )


class ResourceDetailView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, resource_id):
        resource = get_object_or_404(
            Resource.objects.select_related("classroom", "asset"),
            id=resource_id,
        )
        membership = active_membership(request.user, resource.classroom)
        if not membership:
            return Response(status=status.HTTP_403_FORBIDDEN)
        if not resource_read_allowed(membership, resource):
            return Response(status=status.HTTP_403_FORBIDDEN)

        return Response(ResourceSerializer(resource).data)

    @transaction.atomic
    def patch(self, request, resource_id):
        candidate = get_object_or_404(
            Resource.objects.select_related("classroom"),
            id=resource_id,
        )
        if (not active_teacher_membership(request.user, candidate.classroom)
                or candidate.uploaded_by_id != request.user.id):
            return Response(status=status.HTTP_403_FORBIDDEN)
        # Same classroom-first lock as the teaching start paths. Reload the
        # resource under lock so simultaneous PATCHes cannot save stale
        # identity fields while changing only a name or visibility.
        classroom = get_object_or_404(
            Classroom.objects.select_for_update(), pk=candidate.classroom_id,
        )
        resource = get_object_or_404(
            Resource.objects.select_for_update(), id=resource_id, classroom=classroom,
        )
        if (not active_teacher_membership(request.user, classroom)
                or resource.uploaded_by_id != request.user.id):
            return Response(status=status.HTTP_403_FORBIDDEN)
        blocked = class_write_blocked(classroom)
        if blocked:
            return blocked

        serializer = ResourceSerializer(
            resource,
            data=request.data,
            partial=True,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    @transaction.atomic
    def delete(self, request, resource_id):
        candidate = get_object_or_404(Resource, id=resource_id)
        classroom = get_object_or_404(Classroom.objects.select_for_update(), pk=candidate.classroom_id)
        resource = get_object_or_404(Resource.objects.select_for_update(), pk=resource_id, classroom=classroom)
        if (not active_teacher_membership(request.user, classroom)
                or resource.uploaded_by_id != request.user.id):
            return Response(status=status.HTTP_403_FORBIDDEN)
        blocked = class_write_blocked(resource.classroom)
        if blocked:
            return blocked

        # Some old/imported Class Memory snapshots reference the resource
        # only in immutable JSON, without a TeachingMoment FK to PROTECT it.
        # Keep those files available for authorized historical PDF/ink replay.
        if resource_in_committed_snapshot(resource):
            return Response(
                {
                    "code": "resource_in_saved_memory",
                    "detail": (
                        "This resource is part of saved teaching history and cannot be deleted. "
                        "Change its visibility instead so existing Class Memory remains replayable."
                    ),
                },
                status=status.HTTP_409_CONFLICT,
            )

        try:
            resource.delete()
        except ProtectedError:
            return Response(
                {
                    "code": "resource_in_saved_memory",
                    "detail": (
                        "This resource is part of saved teaching history and cannot be deleted. "
                        "Change its visibility instead so existing Class Memory remains replayable."
                    ),
                },
                status=status.HTTP_409_CONFLICT,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


logger = logging.getLogger(__name__)


def _delete_unreferenced_asset_files(file_entries):
    """Delete only unique private storage keys after the DB commit succeeds.

    A failed object-store deletion is logged for reconciliation, never retried
    against an asset still present in the database.
    """
    for storage, name in file_entries:
        try:
            # Recheck after commit: an import could have reused the key.
            # Legacy direct Resource references also preserve the object.
            if (ResourceAsset.objects.filter(Q(file=name) | Q(rendered_pdf=name)).exists()
                    or Resource.objects.filter(storage_key=name).exists()):
                continue
            storage.delete(name)
        except Exception:
            # Do not expose object keys in exception strings or tracebacks.
            logger.warning("Private Library cleanup deferred; reference check or storage operation failed")


class ResourceAssetDetailView(PrivateClassroomResponseMixin, APIView):
    def delete(self, request, asset_id):
        # Lock in the same order as the upload quota admission path. This
        # prevents concurrent deletion/upload accounting races.
        try:
            with transaction.atomic():
                User.objects.select_for_update().only("id").get(pk=request.user.pk)
                asset = get_object_or_404(
                    ResourceAsset.objects.select_for_update(),
                    id=asset_id, uploaded_by=request.user,
                )
                # Never cascade into a class or a saved teaching trace.
                # A teacher must explicitly detach each eligible class
                # association first; teaching moments are PROTECTed.
                if Resource.objects.filter(asset=asset).exists():
                    return Response({
                        "code": "library_asset_in_use",
                        "detail": (
                            "Remove this file from its classes first. If it is "
                            "part of saved teaching history, keep it to preserve "
                            "Class Memory replay."
                        ),
                    }, status=status.HTTP_409_CONFLICT)

                pending_files = []
                for field in ("file", "rendered_pdf"):
                    stored = getattr(asset, field)
                    if not stored or not stored.name:
                        continue
                    # Legacy or imported rows may share a physical storage
                    # key. Removing one metadata row must never delete the
                    # bytes of another asset still referencing that key.
                    if ResourceAsset.objects.exclude(pk=asset.pk).filter(
                        Q(file=stored.name) | Q(rendered_pdf=stored.name),
                    ).exists():
                        continue
                    pending_files.append((stored.storage, stored.name))

                asset.delete()  # ForeignKey PROTECT is the final guard.
                transaction.on_commit(
                    lambda files=tuple(pending_files): _delete_unreferenced_asset_files(files)
                )
        except (ProtectedError, IntegrityError):
            # Includes a concurrent resource attach that wins the FK race.
            return Response({
                "code": "library_asset_in_use",
                "detail": "This file is still used by a class or a saved lesson.",
            }, status=status.HTTP_409_CONFLICT)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ResourceAssetListCreateView(PrivateClassroomResponseMixin, APIView):
    throttle_scope = "library_upload"

    def get_throttles(self):
        # Reject abusive upload bursts in DRF.initial(), before request.data
        # parses/scans an attacker-supplied PDF, image or PPTX archive.
        # Browsing a user's Library must not consume the upload budget.
        if self.request.method == "POST":
            return [ScopedRateThrottle()]
        return []

    def get(self, request):
        # An uploader can retain their original after classroom revocation,
        # but must not receive former school/class names or resource IDs.
        # Prefetch only currently authorized teacher associations in bulk.
        allowed_classes = accessible_teacher_classroom_ids(request.user)
        visible_associations = Resource.objects.filter(
            uploaded_by=request.user, classroom_id__in=allowed_classes,
        ).select_related("classroom")
        assets = (
            ResourceAsset.objects.filter(uploaded_by=request.user)
            .prefetch_related(Prefetch(
                "class_resources",
                queryset=visible_associations,
                to_attr="_authorized_class_links",
            ))
        )
        return Response(
            ResourceAssetSerializer(
                assets,
                many=True,
                context={"request": request},
            ).data
        )

    def post(self, request):
        # Uploads are a teaching capability, not a general authenticated
        # account storage service. Protect storage and parser CPU from a
        # large population of student/unenrolled accounts; this check does
        # not prevent a former teacher from listing/deleting owned files.
        if not has_teaching_entitlement(request.user):
            return Response(
                {"detail": "Active teaching access is required to upload Library files."},
                status=status.HTTP_403_FORBIDDEN,
            )
        data = request.data
        rejected = getattr(request._request, "library_upload_rejected", None)
        if rejected:
            return Response({"detail": "Upload exactly one file within the size limit."}, status=rejected)
        # Reject the whole request even if an alternate parser/handler supplied
        # a completed part; the serializer's last-value selection is not a
        # single-file authorization boundary.
        if list(request.FILES) != ["file"] or len(request.FILES.getlist("file")) != 1:
            return Response({"file": ["Upload exactly one Library file."]}, status=400)
        serializer = ResourceAssetSerializer(
            data=data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        asset, usage = create_asset_with_budget(user=request.user, serializer=serializer)
        if asset is None:
            return Response(
                {
                    "code": "original_upload_quota_exceeded",
                    "detail": (
                        "Your Library upload budget is full. Reuse an existing "
                        "Library asset instead of uploading another copy, or "
                        "contact the administrator for more capacity."
                    ),
                    **usage,
                },
                status=status.HTTP_409_CONFLICT,
            )
        return Response(
            ResourceAssetSerializer(
                asset,
                context={"request": request},
            ).data,
            status=status.HTTP_201_CREATED,
        )


class ResourceStorageUsageView(PrivateClassroomResponseMixin, APIView):
    def get(self, request):
        # Account-scoped aggregate: no upload URLs, resource names or file
        # contents are exposed; students can inspect only their own usage.
        response = Response(original_upload_usage(request.user))
        response["Cache-Control"] = "private, no-store"
        return response


class ResourceFileView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, resource_id):
        resource, denied = resource_for_member_or_403(request, resource_id)
        if denied:
            return denied
        verify = member_material_recheck(request, resource_id, resource)
        if not resource.asset_id or not resource.asset.file:
            return Response(status=status.HTTP_404_NOT_FOUND)

        content_type, attachment = safe_asset_delivery(resource.asset, resource.kind, download=request.query_params.get("download") == "1")
        try:
            response = open_file_response(
                resource.asset.file,
                as_attachment=attachment,
                filename=resource.asset.original_name,
                content_type=content_type,
                verify=verify,
            )
        except STORAGE_READ_ERRORS as exc:
            status_code, payload = storage_read_failure(exc)
            return Response(payload, status=status_code)
        response["Cache-Control"] = "private, no-store"
        # Django's XFrameOptionsMiddleware defaults to DENY. The teaching
        # desk embeds this authorized file URL in a same-origin PDF iframe;
        # Firefox honors DENY and otherwise displays a blocked-page warning.
        # Permit only inline PDFs to be framed by our *own* origin. Keep
        # download responses, other assets and all unrelated views protected.
        if content_type == "application/pdf" and not attachment:
            response["X-Frame-Options"] = "SAMEORIGIN"
        return response

def resource_for_member_or_403(request, resource_id):
    resource = get_object_or_404(
        Resource.objects.select_related("classroom", "asset"),
        id=resource_id,
    )
    membership = active_membership(request.user, resource.classroom)
    # The joined membership user reflects the current account state rather
    # than the user object cached by authentication at request start.
    if not membership or not membership.user.is_active or not resource_read_allowed(
        membership,
        resource,
        allow_live_present_only=True,
    ):
        return resource, Response(status=status.HTTP_403_FORBIDDEN)
    return resource, None


def member_material_recheck(request, resource_id, resource):
    expected = material_registration(resource)
    expected_org = resource.classroom.organization_id

    def verify():
        current, denied = resource_for_member_or_403(request, resource_id)
        if denied is not None:
            raise PermissionDenied("Material access is no longer available.")
        if (current.classroom.organization_id != expected_org
                or material_registration(current) != expected):
            raise NotFound("Teaching material changed. Reopen the document.")
    return verify


class ResourcePreviewView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, resource_id):
        resource, denied = resource_for_member_or_403(request, resource_id)
        if denied:
            return denied
        verify = member_material_recheck(request, resource_id, resource)
        if resource.kind == Resource.Kind.LINK:
            verify()
            return Response(
                {
                    "resource_id": str(resource.id),
                    "name": resource.name,
                    "kind": "link",
                    "page_count": 1,
                    "source_url": safe_external_http_url(resource.source_url),
                }
            )

        try:
            payload = resource_preview_manifest(resource)
        except STORAGE_READ_ERRORS as exc:
            status_code, payload = storage_read_failure(exc)
            return Response(payload, status=status_code)
        except (ValueError, zipfile.BadZipFile):
            detail = (
                "This presentation cannot be previewed. Re-upload it as a .pptx file."
                if resource.kind == Resource.Kind.PPTX
                else "This document cannot be previewed."
            )
            return Response({"detail": detail}, status=status.HTTP_422_UNPROCESSABLE_ENTITY)
        except Exception:
            return Response(
                {"detail": "Kakshya could not prepare this document preview."},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        verify()
        return Response(payload)


class ResourceRenderedPdfView(PrivateClassroomResponseMixin, APIView):
    """PDF conversion is served only after the original resource ACL passes."""

    def get(self, request, resource_id):
        resource, denied = resource_for_member_or_403(request, resource_id)
        if denied:
            return denied
        if (resource.kind != Resource.Kind.PPTX or not resource.asset_id
                or not resource.asset.rendered_pdf
                or not resource.asset.rendered_pdf_source_sha256):
            return Response(status=status.HTTP_404_NOT_FOUND)
        verify = member_material_recheck(request, resource_id, resource)
        try:
            response = open_file_response(resource.asset.rendered_pdf, content_type="application/pdf",
                                          verify=verify)
        except STORAGE_READ_ERRORS as exc:
            status_code, payload = storage_read_failure(exc)
            return Response(payload, status=status_code)
        response["Content-Disposition"] = 'inline; filename="presentation.pdf"'
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        response["X-Frame-Options"] = "SAMEORIGIN"
        return response


class ResourcePptxMediaView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, resource_id):
        resource, denied = resource_for_member_or_403(request, resource_id)
        if denied:
            return denied
        if resource.kind != Resource.Kind.PPTX:
            return Response(status=status.HTTP_404_NOT_FOUND)

        verify = member_material_recheck(request, resource_id, resource)
        try:
            payload, content_type = pptx_media_bytes(
                resource,
                request.query_params.get("path", ""),
            )
        except STORAGE_READ_ERRORS as exc:
            status_code, payload = storage_read_failure(exc)
            return Response(payload, status=status_code)
        except (KeyError, zipfile.BadZipFile):
            return Response(status=status.HTTP_404_NOT_FOUND)
        except ValueError:
            return Response(
                {"detail": "This presentation media is invalid or exceeds safety limits."},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        verify()
        response = HttpResponse(payload, content_type=content_type)
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response

