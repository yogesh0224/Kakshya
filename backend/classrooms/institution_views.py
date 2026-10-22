"""Institution administration: role-scoped roster and existing Class Memory oversight.

No changes to Class Memory writers, authentication sessions, or independent classes.
Only active owner/coordinator members can administer or inspect an institution.
"""
import secrets

from django.core.validators import validate_email
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from authenticate.access import has_teaching_entitlement
from authenticate.models import TeachingEntitlement, User
from authenticate.views import create_username
from teaching.models import ClassMemory
from .models import Classroom, ClassMembership, Organization, OrganizationMembership


STAFF = (OrganizationMembership.Role.OWNER, OrganizationMembership.Role.COORDINATOR)


def staff_membership(user, organization):
    if not user or not user.is_authenticated:
        return None
    return OrganizationMembership.objects.filter(
        organization=organization, user=user, is_active=True, role__in=STAFF,
    ).first()


def readable_user(user):
    return {"id": str(user.id), "name": user.display_name or user.username, "email": user.email}


def readable_member(member):
    return {
        **readable_user(member.user), "membership_id": str(member.id),
        "role": member.role, "active": member.is_active,
    }


def read_classroom(classroom):
    active = list(classroom.memberships.filter(status=ClassMembership.Status.ACTIVE)
                  .select_related("user"))
    return {
        "id": str(classroom.id), "name": classroom.name,
        "subject": classroom.subject, "status": classroom.operational_status,
        "teachers": [readable_user(item.user) for item in active if item.role == ClassMembership.Role.TEACHER],
        "student_count": sum(item.role == ClassMembership.Role.STUDENT for item in active),
    }


def read_memory(memory, *, details=False):
    """Expose authoritative lesson order and material *names*, not private file bytes.

    This is an institutional read-only projection of existing, completed Class
    Memory. Student projections and teacher-private source files remain separate.
    """
    snapshot = memory.snapshot or {}
    trace = snapshot.get("trace") or []
    materials, seen, timeline = [], set(), []
    for moment in trace:
        resource = moment.get("resource") if isinstance(moment, dict) else None
        board = moment.get("whiteboard") if isinstance(moment, dict) else None
        if resource and isinstance(resource, dict):
            name = str(resource.get("name") or "Material")[:255]
            key = str(resource.get("id") or name)
            if key not in seen:
                materials.append({"name": name, "kind": resource.get("kind") or "file"})
                seen.add(key)
            if details:
                timeline.append({
                    "kind": "resource", "name": name,
                    "page": resource.get("position"),
                })
        elif board and isinstance(board, dict) and details:
            timeline.append({"kind": "whiteboard", "name": str(board.get("name") or "Whiteboard")[:255]})
    record = {
        "id": str(memory.id), "class_id": str(memory.classroom_id),
        "class_name": memory.classroom.name, "subject": memory.classroom.subject,
        "teacher": readable_user(memory.session.started_by),
        "title": memory.title, "started_at": memory.session.started_at,
        "ended_at": memory.session.ended_at, "saved_at": memory.created_at,
        "moment_count": len(trace), "materials": materials,
    }
    if details:
        record["timeline"] = timeline
    return record


def require_staff(request, organization):
    if not staff_membership(request.user, organization):
        return Response({"detail": "Institution access denied."}, status=status.HTTP_403_FORBIDDEN)
    return None


class InstitutionListCreateView(APIView):
    def get(self, request):
        memberships = OrganizationMembership.objects.filter(
            user=request.user, is_active=True, role__in=STAFF,
        ).select_related("organization")
        return Response({
            "institutions": [{
                "id": str(m.organization_id), "name": m.organization.name, "role": m.role,
            } for m in memberships],
            "can_create": bool(request.user.is_staff or has_teaching_entitlement(request.user)),
        })

    @transaction.atomic
    def post(self, request):
        if not (request.user.is_staff or has_teaching_entitlement(request.user)):
            return Response({"detail": "Approved teaching access is required to create an institution."},
                            status=status.HTTP_403_FORBIDDEN)
        name = request.data.get("name")
        if not isinstance(name, str) or not 2 <= len(name.strip()) <= 180:
            return Response({"detail": "Enter an institution name (2–180 characters)."},
                            status=status.HTTP_400_BAD_REQUEST)
        org = Organization.objects.create(name=name.strip(), created_by=request.user)
        OrganizationMembership.objects.create(
            organization=org, user=request.user, role=OrganizationMembership.Role.OWNER,
        )
        return Response({"id": str(org.id), "name": org.name, "role": "owner"},
                        status=status.HTTP_201_CREATED)


class InstitutionOverviewView(APIView):
    def get(self, request, org_id):
        org = get_object_or_404(Organization, id=org_id)
        denied = require_staff(request, org)
        if denied:
            return denied
        members = OrganizationMembership.objects.filter(
            organization=org, is_active=True,
        ).select_related("user")
        classes = Classroom.objects.filter(organization=org).prefetch_related("memberships__user")
        # Limit response size; lessons are ordered newest first. Every row is
        # already a committed Class Memory, not a schedule or upload estimate.
        recent = ClassMemory.objects.filter(classroom__organization=org).select_related(
            "session__started_by", "classroom",
        ).order_by("-created_at")[:100]
        return Response({
            "id": str(org.id), "name": org.name,
            "role": staff_membership(request.user, org).role,
            "members": [readable_member(m) for m in members],
            "classes": [read_classroom(c) for c in classes],
            "lessons": [read_memory(m) for m in recent],
        })


class InstitutionMemberCreateView(APIView):
    @transaction.atomic
    def post(self, request, org_id):
        org = get_object_or_404(Organization, id=org_id)
        denied = require_staff(request, org)
        if denied:
            return denied
        role = request.data.get("role")
        if role not in (OrganizationMembership.Role.TEACHER,
                        OrganizationMembership.Role.STUDENT,
                        OrganizationMembership.Role.COORDINATOR):
            return Response({"detail": "Choose teacher, student or coordinator."},
                            status=status.HTTP_400_BAD_REQUEST)
        if role == OrganizationMembership.Role.COORDINATOR and (
            staff_membership(request.user, org).role != OrganizationMembership.Role.OWNER
        ):
            return Response({"detail": "Only owners can add coordinators."},
                            status=status.HTTP_403_FORBIDDEN)
        name = request.data.get("name")
        email = request.data.get("email")
        if not isinstance(name, str) or not 2 <= len(name.strip()) <= 150:
            return Response({"detail": "Enter a full name (2–150 characters)."},
                            status=status.HTTP_400_BAD_REQUEST)
        if not isinstance(email, str):
            return Response({"detail": "Enter a valid email."}, status=status.HTTP_400_BAD_REQUEST)
        email = email.strip().lower()
        try:
            validate_email(email)
        except ValidationError:
            return Response({"detail": "Enter a valid email."}, status=status.HTTP_400_BAD_REQUEST)
        if User.objects.filter(email__iexact=email).exists():
            return Response({
                "detail": "This email already has a Kakshya account. Ask the person to use their existing account; do not create a duplicate."
            }, status=status.HTTP_409_CONFLICT)
        temporary_password = secrets.token_urlsafe(20)
        try:
            user = User.objects.create_user(
                username=create_username(email), email=email,
                display_name=name.strip(), password=temporary_password,
                must_change_password=True,
            )
        except IntegrityError:
            return Response({"detail": "Account already exists."}, status=status.HTTP_409_CONFLICT)
        member = OrganizationMembership.objects.create(
            organization=org, user=user, role=role,
        )
        if role == OrganizationMembership.Role.TEACHER:
            # Institution-created teacher accounts are delegated teaching
            # access by an approved institution admin. School owners must have
            # approved teaching access before creating an institution.
            TeachingEntitlement.objects.update_or_create(
                user=user, defaults={"enabled": True, "granted_by": request.user},
            )
        # Never email plaintext credentials or store them in the org record.
        # Show once to the authorized issuer. Login forces a password change.
        return Response({
            **readable_member(member),
            "temporary_password": temporary_password,
            "instruction": "Copy this password now. It will not be displayed again.",
        }, status=status.HTTP_201_CREATED)


class InstitutionMemberDetailView(APIView):
    @transaction.atomic
    def delete(self, request, org_id, member_id):
        org = get_object_or_404(Organization, id=org_id)
        denied = require_staff(request, org)
        if denied:
            return denied
        member = get_object_or_404(OrganizationMembership, id=member_id, organization=org)
        if member.role == OrganizationMembership.Role.OWNER:
            return Response({"detail": "An institution owner cannot be removed here."},
                            status=status.HTTP_400_BAD_REQUEST)
        if member.role == OrganizationMembership.Role.COORDINATOR and (
            staff_membership(request.user, org).role != OrganizationMembership.Role.OWNER
        ):
            return Response(status=status.HTTP_403_FORBIDDEN)
        member.is_active = False
        member.save(update_fields=["is_active"])
        # Immediately revoke access to this institution's classrooms.
        ClassMembership.objects.filter(
            classroom__organization=org, user=member.user,
        ).update(status=ClassMembership.Status.PAUSED)
        return Response(status=status.HTTP_204_NO_CONTENT)


class InstitutionClassListCreateView(APIView):
    @transaction.atomic
    def post(self, request, org_id):
        org = get_object_or_404(Organization, id=org_id)
        denied = require_staff(request, org)
        if denied:
            return denied
        name, subject = request.data.get("name"), request.data.get("subject", "")
        if not isinstance(name, str) or not 2 <= len(name.strip()) <= 180:
            return Response({"detail": "Enter a class name (2–180 characters)."},
                            status=status.HTTP_400_BAD_REQUEST)
        if not isinstance(subject, str) or len(subject) > 180:
            return Response({"detail": "Subject must have at most 180 characters."},
                            status=status.HTTP_400_BAD_REQUEST)
        classroom = Classroom.objects.create(
            name=name.strip(), subject=subject.strip(), institution=org.name,
            organization=org, created_by=request.user,
        )
        return Response(read_classroom(classroom), status=status.HTTP_201_CREATED)


class InstitutionClassAssignmentView(APIView):
    @transaction.atomic
    def post(self, request, org_id, class_id):
        org = get_object_or_404(Organization, id=org_id)
        denied = require_staff(request, org)
        if denied:
            return denied
        classroom = get_object_or_404(Classroom, id=class_id, organization=org)
        if classroom.operational_status != Classroom.OperationalStatus.ACTIVE:
            return Response({"detail": "Classroom changes are unavailable."},
                            status=status.HTTP_409_CONFLICT)
        membership_id = request.data.get("membership_id")
        member = get_object_or_404(
            OrganizationMembership, id=membership_id, organization=org, is_active=True,
        )
        if member.role not in (
            OrganizationMembership.Role.TEACHER,
            OrganizationMembership.Role.STUDENT,
            OrganizationMembership.Role.OWNER,
        ):
            return Response({"detail": "Assign an active teacher or student."},
                            status=status.HTTP_400_BAD_REQUEST)
        role = (ClassMembership.Role.STUDENT if member.role == OrganizationMembership.Role.STUDENT
                else ClassMembership.Role.TEACHER)
        if role == ClassMembership.Role.TEACHER and not has_teaching_entitlement(member.user):
            return Response({"detail": "This teacher requires teaching access."},
                            status=status.HTTP_409_CONFLICT)
        link, created = ClassMembership.objects.update_or_create(
            classroom=classroom, user=member.user,
            defaults={"role": role, "status": ClassMembership.Status.ACTIVE},
        )
        return Response({
            "class_id": str(classroom.id), "member": readable_member(member), "role": role,
        }, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class InstitutionLessonDetailView(APIView):
    def get(self, request, org_id, memory_id):
        org = get_object_or_404(Organization, id=org_id)
        denied = require_staff(request, org)
        if denied:
            return denied
        memory = get_object_or_404(
            ClassMemory.objects.select_related("session__started_by", "classroom"),
            id=memory_id, classroom__organization=org,
        )
        return Response(read_memory(memory, details=True))
