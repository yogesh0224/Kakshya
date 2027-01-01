"""Institution administration: role-scoped roster and existing Class Memory oversight.

No changes to Class Memory writers, authentication sessions, or independent classes.
Only active owner/coordinator members can administer or inspect an institution.
"""
import secrets
import zipfile
from datetime import timedelta
from uuid import uuid4

from django.conf import settings
from django.core.validators import validate_email
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Prefetch, Exists, OuterRef, Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import NotFound, PermissionDenied

from authenticate.presentation import teacher_label
from authenticate.access import has_teaching_entitlement, can_create_personal_class
from authenticate.models import EmailVerificationState, TeachingEntitlement, User
from authenticate.views import create_username
from django.utils import timezone
from teaching.models import ClassMemory, TeachingSession
from classroom_access.revocation import unfinished_board_turn_exists, UNFINISHED_BOARD_LESSON
from teaching.access import institution_memory_snapshot, institution_memory_resource_ids, institution_memory_trace
from teaching.serializers import ClassMemorySerializer
from .models import Classroom, ClassMembership, Resource
from .academics import apply_change, curriculum, lock_classes
from .previews import resource_preview_manifest, pptx_media_bytes
from .private_responses import PrivateClassroomResponseMixin
from .private_storage import (
    STORAGE_READ_ERRORS, open_file_response, storage_read_failure, safe_asset_delivery,
    material_registration as _institution_material_registration,
)
from .access import institution_role_allows_class_role, valid_resource_asset_provenance
from operations.models import Institution, InstitutionMembership, InstitutionInvitation, Subscription


STAFF = (InstitutionMembership.Role.OWNER, InstitutionMembership.Role.COORDINATOR, InstitutionMembership.Role.MANAGER)
INVITABLE_ROLES = (
    InstitutionMembership.Role.COORDINATOR,
    InstitutionMembership.Role.TEACHER,
    InstitutionMembership.Role.STUDENT,
)


def staff_membership(user, organization):
    if not user or not user.is_authenticated:
        return None
    return InstitutionMembership.objects.filter(
        institution=organization, user=user, user__is_active=True, active=True, role__in=STAFF,
    ).first()


def verified_current_account_email(user):
    """Match proof to the user's current email, not an old verified address."""
    return bool(user and user.is_active and user.email and EmailVerificationState.objects.filter(
        user=user, verified_at__isnull=False, verified_email__iexact=user.email,
    ).exists())


def readable_user(user):
    return {"id": str(user.id), "name": user.display_name or user.username, "email": user.email, "username": user.username}


def lesson_teacher_identity(user):
    # Lesson history and live status do not need sign-in or contact details.
    return {"id": str(user.id), "name": teacher_label(user.display_name)}


def readable_member(member):
    return {
        **readable_user(member.user), "membership_id": str(member.id),
        "role": member.role, "active": member.active,
        "is_active": member.user.is_active,
    }


def assignment_eligibility(member, *, teaching_enabled):
    """Shared policy for the staff-visible projection and the assignment write."""
    role = (ClassMembership.Role.STUDENT if member.role == InstitutionMembership.Role.STUDENT
            else ClassMembership.Role.TEACHER)
    if not member.active:
        return {"allowed": False, "role": role, "reason": "Institution membership is inactive."}
    if not member.user.is_active:
        return {"allowed": False, "role": role, "reason": "Account is inactive."}
    if not institution_role_allows_class_role(member.role, role):
        return {"allowed": False, "role": role, "reason": "Institution role cannot be assigned."}
    if role == ClassMembership.Role.TEACHER and not teaching_enabled:
        return {"allowed": False, "role": role, "reason": "This teacher requires teaching access."}
    return {"allowed": True, "role": role, "reason": ""}


def read_classroom(classroom, *, active_roles=None, entitled_teacher_ids=None):
    assigned = getattr(classroom, "_org_assigned", None)
    if assigned is None:
        assigned = list(classroom.memberships.filter(
            status=ClassMembership.Status.ACTIVE,
        ).select_related("user"))
    if active_roles is None:
        active_roles = dict(InstitutionMembership.objects.filter(
            institution_id=classroom.organization_id,
            user_id__in=[item.user_id for item in assigned], active=True,
        ).values_list("user_id", "role"))
    if entitled_teacher_ids is None:
        entitled_teacher_ids = set(TeachingEntitlement.objects.filter(
            enabled=True, user_id__in=[item.user_id for item in assigned],
        ).values_list("user_id", flat=True))
    active = [
        item for item in assigned
        if item.user.is_active
        and institution_role_allows_class_role(active_roles.get(item.user_id), item.role)
        and (item.role != ClassMembership.Role.TEACHER or item.user_id in entitled_teacher_ids)
    ]
    return {
        "id": str(classroom.id), "name": classroom.name,
        "subject": classroom.subject, "status": classroom.operational_status,
        "teachers": [readable_user(item.user) for item in active if item.role == ClassMembership.Role.TEACHER],
        "students": [readable_user(item.user) for item in active if item.role == ClassMembership.Role.STUDENT],
        "student_count": sum(item.role == ClassMembership.Role.STUDENT for item in active),
    }


def read_memory(memory, *, details=False, allowed_ids=None):
    """Expose authoritative lesson order and material *names*, not private file bytes.

    This is an institutional read-only projection of existing, completed Class
    Memory. Student projections and teacher-private source files remain separate.
    """
    # Staff oversight includes resources actually presented in this lesson,
    # regardless of student visibility; unpresented and wrong-class resources
    # are not grants. No annotation/whiteboard projection for metadata alone.
    trace = institution_memory_trace(memory, allowed_ids)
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
        "teacher": lesson_teacher_identity(memory.session.started_by),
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


class InstitutionListCreateView(PrivateClassroomResponseMixin, APIView):
    def get(self, request):
        # Staff can manage an institution; assigned teachers only see their
        # own institution entry. This does NOT grant admin overview access.
        entitled = has_teaching_entitlement(request.user)
        assigned = ClassMembership.objects.filter(
            classroom__organization_id=OuterRef("institution_id"),
            classroom__operational_status=Classroom.OperationalStatus.ACTIVE,
            user=request.user, role=ClassMembership.Role.TEACHER,
            status=ClassMembership.Status.ACTIVE,
        )
        from classroom_access.section_shifts import cover_classes
        from classroom_access.teaching_services import nepal_day
        scheduled = cover_classes(request.user, nepal_day()).filter(
            organization_id=OuterRef('institution_id')) if entitled else Classroom.objects.none()
        memberships = InstitutionMembership.objects.filter(
            user=request.user, active=True, institution__active=True,
        ).annotate(assigned_teacher=Exists(assigned) | Exists(scheduled)).filter(
            Q(role__in=STAFF) | (
                Q(role=InstitutionMembership.Role.TEACHER, assigned_teacher=True)
                if entitled else Q(pk__isnull=True)
            )
        ).select_related("institution")
        pending = InstitutionInvitation.objects.filter(
            user=request.user, status=InstitutionInvitation.Status.PENDING,
            expires_at__gt=timezone.now(), institution__active=True,
        ).select_related("institution")
        return Response({
            "institutions": [{
                "id": str(m.institution_id), "name": m.institution.name, "role": m.role,
                "is_assigned_teacher": bool(entitled and m.assigned_teacher),
            } for m in memberships],
            "invitations": [{
                "id": str(inv.id), "institution_name": inv.institution.name,
                "role": inv.role, "expires_at": inv.expires_at,
            } for inv in pending],
            "can_create": bool(
                request.user.is_staff or (
                    can_create_personal_class(request.user)
                    and not settings.KAKSHYA_INSTITUTION_REVIEW_ONLY
                )
            ),
        })

    @transaction.atomic
    def post(self, request):
        if settings.KAKSHYA_INSTITUTION_REVIEW_ONLY and not request.user.is_staff:
            return Response({
                "detail": "New institutions require platform review. Request access from Institutions.",
            }, status=status.HTTP_403_FORBIDDEN)
        if not (request.user.is_staff or can_create_personal_class(request.user)):
            return Response({"detail": "Approved teaching access is required to create an institution."},
                            status=status.HTTP_403_FORBIDDEN)
        name = request.data.get("name")
        if not isinstance(name, str) or not 2 <= len(name.strip()) <= 180:
            return Response({"detail": "Enter an institution name (2–180 characters)."},
                            status=status.HTTP_400_BAD_REQUEST)
        org = Institution.objects.create(name=name.strip(), code=secrets.token_hex(8).upper(), created_by=request.user)
        InstitutionMembership.objects.create(
            institution=org, user=request.user, role=InstitutionMembership.Role.OWNER,
        )
        return Response({"id": str(org.id), "name": org.name, "role": "owner"},
                        status=status.HTTP_201_CREATED)


def institution_enabled_rooms_prefetch(org_id):
    """Shared room projection for already scoped institution classes."""
    from classroom_access.models import RoomDevice

    return Prefetch(
        "room_devices",
        queryset=RoomDevice.objects.filter(
            institution_id=org_id, enabled=True,
        ).only("id", "name").order_by("name"),
        to_attr="_enabled_institution_rooms",
    )


class InstitutionTeacherWorkspaceView(PrivateClassroomResponseMixin, APIView):
    """Personal-account-only institution teaching dashboard; never board access."""

    permission_classes = [IsAuthenticated]

    def get(self, request, org_id):
        from classroom_access.models import TeacherDailyPin
        from classroom_access.teaching_services import nepal_day
        from classroom_access.teacher_agenda import teacher_day_agenda

        org = get_object_or_404(Institution, id=org_id, active=True)
        membership = InstitutionMembership.objects.filter(
            institution=org, user=request.user, active=True,
            role__in=(InstitutionMembership.Role.TEACHER, *STAFF),
        ).first()
        if (membership is None or not has_teaching_entitlement(request.user)):
            return Response({"detail": "Teaching access to this institution is unavailable."},
                            status=status.HTTP_403_FORBIDDEN)
        from classroom_access.section_shifts import cover_classes
        from operations.models import SectionOpening
        day = nepal_day()
        regular = Classroom.objects.filter(
            organization=org, operational_status=Classroom.OperationalStatus.ACTIVE,
            memberships__user=request.user,
            memberships__role=ClassMembership.Role.TEACHER,
            memberships__status=ClassMembership.Status.ACTIVE,
        )
        classes = list((regular | cover_classes(request.user, day, org).filter(organization=org))
                       .distinct().order_by('name').prefetch_related(institution_enabled_rooms_prefetch(org.pk)))
        if not classes:
            return Response({"detail": "You are not assigned to an active class here."},
                            status=status.HTTP_403_FORBIDDEN)
        from classroom_access.models import ClassShift
        regular_ids = set(regular.values_list('pk', flat=True))
        agenda = teacher_day_agenda(institution=org, teacher=request.user, classes=classes, day=day)
        shifts = list(ClassShift.objects.filter(
            Q(classroom__in=regular) | Q(pk__in=SectionOpening.objects.filter(
                teachers__user=request.user, day=day).values('shift_id')),
            classroom__in=classes, local_date=day,
        ).order_by("opens_at").values(
            "id", "classroom_id", "label", "opens_at", "closes_at", "status",
        ))
        # Not a deliverable PIN; the stored verifier cannot be reversed.
        # Daily teacher secrets require separate authenticated delivery.
        issued = TeacherDailyPin.objects.filter(
            institution=org, teacher=request.user,
            local_date=day, revoked_at__isnull=True,
        ).exists()
        return Response({
            "id": str(org.id),
            "display_name": org.name,
            "role": membership.role,
            "local_date": day.isoformat(),
            "teacher_id": str(request.user.pk),
            "agenda": agenda,
            "pin_status": "issued" if issued else "not_issued",
            "pin_delivery_available": False,
            "classes": [{
                "id": str(c.id), "name": c.name, "subject": c.subject,
                "scheduled_only": c.pk not in regular_ids,
                "rooms": [{
                    "id": str(room.id), "name": room.name,
                } for room in c._enabled_institution_rooms],
            } for c in classes],
            "shifts": [{
                **item, "id": str(item["id"]),
                "classroom_id": str(item["classroom_id"]),
            } for item in shifts],
            "uploads_on_classroom_board": False,
            "personal_materials_on_classroom_board": False,
        })


class InstitutionInviteExistingView(PrivateClassroomResponseMixin, APIView):
    """Invite only an existing identity; access starts after self-acceptance."""

    @transaction.atomic
    def post(self, request, org_id):
        org = get_object_or_404(Institution.objects.select_for_update(), id=org_id, active=True)
        denied = require_staff(request, org)
        if denied:
            return denied
        email, role = request.data.get("email"), request.data.get("role")
        if role not in INVITABLE_ROLES:
            return Response({"detail": "Choose coordinator, teacher or student."},
                            status=status.HTTP_400_BAD_REQUEST)
        if role == InstitutionMembership.Role.COORDINATOR and (
            staff_membership(request.user, org).role != InstitutionMembership.Role.OWNER
        ):
            return Response(status=status.HTTP_403_FORBIDDEN)
        if not isinstance(email, str) or not email.strip():
            return Response({"detail": "Enter the existing account email."},
                            status=status.HTTP_400_BAD_REQUEST)
        # Institutional privileges must not be delegated through an
        # ambiguous email identity (legacy databases may contain duplicates).
        matches = list(User.objects.filter(email__iexact=email.strip()).order_by("id")[:2])
        if not matches:
            return Response({"detail": "No active Kakshya account uses that email."},
                            status=status.HTTP_404_NOT_FOUND)
        if len(matches) != 1:
            return Response({"detail": "This email identifies multiple accounts. Contact Kakshya support."},
                            status=status.HTTP_409_CONFLICT)
        user = matches[0]
        if not user.is_active:
            return Response({"detail": "No active Kakshya account uses that email."},
                            status=status.HTTP_404_NOT_FOUND)
        if role == InstitutionMembership.Role.COORDINATOR and not verified_current_account_email(user):
            return Response({
                "detail": "The coordinator must verify their current Kakshya account email before you can invite them.",
            }, status=status.HTTP_409_CONFLICT)
        existing = InstitutionMembership.objects.filter(institution=org, user=user).first()
        if existing and existing.active:
            return Response({"detail": "This account already belongs to the institution."},
                            status=status.HTTP_409_CONFLICT)
        now = timezone.now()
        values = {
            "role": role, "status": InstitutionInvitation.Status.PENDING,
            "invited_by": request.user,
            # Only leadership offers display the already-known destination.
            "invited_email": email.strip() if role == InstitutionMembership.Role.COORDINATOR else "",
            "expires_at": now + timedelta(days=14),
            "responded_at": None,
        }
        # One row per institution/account, but one UUID per offer. The row
        # has no modeled inbound foreign keys. Reissue invalidates even an
        # old same-role offer. An old client cannot accept or decline the
        # replacement using the previous UUID. Keep the institution-first
        # lock order shared with acceptance, and never save a changed PK on
        # a model instance (Django could insert rather than update).
        previous = InstitutionInvitation.objects.select_for_update().filter(
            institution=org, user=user,
        ).only("id").first()
        invitation_id = uuid4()
        if previous is None:
            InstitutionInvitation.objects.create(
                id=invitation_id, institution=org, user=user, **values,
            )
        else:
            InstitutionInvitation.objects.filter(
                pk=previous.pk, institution=org, user=user,
            ).update(id=invitation_id, created_at=now, **values)
        return Response({"id": str(invitation_id), "role": role,
                         "detail": "Invitation added to the existing user's Kakshya account."},
                        status=status.HTTP_201_CREATED)


class InstitutionInvitationAnswerView(PrivateClassroomResponseMixin, APIView):
    @transaction.atomic
    def post(self, request, invitation_id, action):
        if action not in ("accept", "decline"):
            return Response(status=status.HTTP_404_NOT_FOUND)
        # Locate only the invitee's institution, without taking an invitation
        # lock first. Creation/reissue and roster removal lock institution
        # first; an implicit joined FOR UPDATE does not guarantee that order.
        candidate = get_object_or_404(
            InstitutionInvitation.objects.only("institution_id"),
            id=invitation_id, user=request.user,
        )
        org = get_object_or_404(
            Institution.objects.select_for_update(), id=candidate.institution_id,
        )
        invitation = get_object_or_404(
            InstitutionInvitation.objects.select_for_update(),
            id=invitation_id, user=request.user, institution=org,
        )
        if (invitation.status != InstitutionInvitation.Status.PENDING or
                invitation.expires_at <= timezone.now() or not org.active):
            return Response({"detail": "This invitation is no longer available."},
                            status=status.HTTP_409_CONFLICT)
        if action == "accept":
            # TextChoices alone does not validate legacy/imported stored rows.
            # Never turn a malformed invitation into an arbitrary roster role.
            if invitation.role not in INVITABLE_ROLES:
                return Response({"detail": "This invitation role is not available."},
                                status=status.HTTP_409_CONFLICT)
            invitee = get_object_or_404(User, pk=request.user.pk)
            if not invitee.is_active:
                return Response({"detail": "This account is inactive."},
                                status=status.HTTP_403_FORBIDDEN)
            # An invitation is not a durable grant of the sender's authority.
            # Check the sender's CURRENT active institution role for every
            # invitation type, including teacher and student invitations.
            issuer_roles = (
                (InstitutionMembership.Role.OWNER,)
                if invitation.role == InstitutionMembership.Role.COORDINATOR
                else STAFF
            )
            if not InstitutionMembership.objects.filter(
                institution_id=invitation.institution_id,
                user_id=invitation.invited_by_id,
                user__is_active=True,
                role__in=issuer_roles,
                active=True,
            ).exists():
                return Response({
                    "detail": "This invitation is no longer authorized. Ask an active institution administrator to invite you.",
                }, status=status.HTTP_409_CONFLICT)

            # A previously invited account might have been made an owner or
            # coordinator by another authorized path in the meantime.
            # Never silently downgrade/overwrite that active membership.
            if invitation.role == InstitutionMembership.Role.COORDINATOR and not verified_current_account_email(invitee):
                return Response({
                    "detail": "Verify your current Kakshya account email before accepting this coordinator invitation.",
                }, status=status.HTTP_409_CONFLICT)
            if InstitutionMembership.objects.select_for_update().filter(
                institution_id=invitation.institution_id,
                user=request.user, active=True,
            ).exists():
                return Response({
                    "detail": "You already belong to this institution. The pending invitation cannot replace your role.",
                }, status=status.HTTP_409_CONFLICT)
            if invitation.role == InstitutionMembership.Role.TEACHER:
                subscription = org.subscriptions.filter(
                    status__in=[Subscription.Status.ACTIVE, Subscription.Status.TRIALING],
                ).order_by("-updated_at").first()
                if subscription and org.memberships.filter(
                    role=InstitutionMembership.Role.TEACHER, active=True,
                ).count() >= subscription.teacher_seats:
                    return Response({"detail": "This institution has no available teacher seats."},
                                    status=status.HTTP_409_CONFLICT)
            if invitation.role == InstitutionMembership.Role.TEACHER:
                existing_entitlement = TeachingEntitlement.objects.filter(user=request.user).first()
                if existing_entitlement and not existing_entitlement.enabled:
                    return Response({"detail": "Teaching access is paused. Contact Kakshya support."},
                                    status=status.HTTP_409_CONFLICT)
            InstitutionMembership.objects.update_or_create(
                institution=org, user=request.user,
                defaults={"role": invitation.role, "active": True},
            )
            if invitation.role == InstitutionMembership.Role.TEACHER:
                TeachingEntitlement.objects.get_or_create(
                    user=request.user, defaults={
                        "enabled": True, "enabled_at": timezone.now(),
                        "granted_by": invitation.invited_by,
                        "personal_class_creation_allowed": False,
                    },
                )
            invitation.status = InstitutionInvitation.Status.ACCEPTED
        elif action == "decline":
            invitation.status = InstitutionInvitation.Status.DECLINED
        else:
            return Response(status=status.HTTP_404_NOT_FOUND)
        invitation.responded_at = timezone.now()
        invitation.invited_email = ""
        invitation.save(update_fields=["status", "responded_at", "invited_email"])
        return Response({"status": invitation.status, "institution_id": str(invitation.institution_id)})


class InstitutionOverviewView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, org_id):
        org = get_object_or_404(Institution, id=org_id, active=True)
        denied = require_staff(request, org)
        if denied:
            return denied
        members = list(InstitutionMembership.objects.filter(
            institution=org, active=True,
        ).select_related("user"))
        active_roles = {member.user_id: member.role for member in members}
        classes = list(Classroom.objects.filter(organization=org).prefetch_related(
            Prefetch(
                "memberships",
                queryset=ClassMembership.objects.filter(
                    status=ClassMembership.Status.ACTIVE,
                ).select_related("user"),
                to_attr="_org_assigned",
            ),
        ))
        # One bulk entitlement query covers assigned AND unassigned members.
        teacher_ids = {member.user_id for member in members
                       if member.role != InstitutionMembership.Role.STUDENT}
        entitled_teacher_ids = set(TeachingEntitlement.objects.filter(
            user_id__in=teacher_ids, enabled=True,
        ).values_list("user_id", flat=True))
        # Limit response size; lessons are ordered newest first. Every row is
        # already a committed Class Memory, not a schedule or upload estimate.
        recent = list(ClassMemory.objects.filter(classroom__organization=org).select_related(
            "session__started_by", "classroom",
        ).order_by("-created_at")[:100])
        lesson_resources = institution_memory_resource_ids(recent)
        live = TeachingSession.objects.filter(
            classroom__organization=org, status=TeachingSession.Status.ACTIVE,
        ).select_related("started_by", "classroom").order_by("-started_at")[:50]
        acting_role = active_roles.get(request.user.id)
        owner_only = acting_role == InstitutionMembership.Role.OWNER
        # Only the owner can view outstanding leadership invitations. A
        # coordinator sees the team's accepted members, not unaccepted grants.
        coordinator_invitations = list(
            InstitutionInvitation.objects.filter(
                institution=org,
                role=InstitutionMembership.Role.COORDINATOR,
                status=InstitutionInvitation.Status.PENDING,
                expires_at__gt=timezone.now(),
            ).only("id", "invited_email", "expires_at").order_by("-created_at")[:25]
        ) if owner_only else []
        # This is a *record*, not a payment receipt or evidence that all
        # classroom authorization paths enforce the subscription end date.
        owner_plan = org.subscriptions.order_by("-updated_at").first() if owner_only else None
        return Response({
            "id": str(org.id), "name": org.name,
            "role": acting_role,
            "academics": curriculum(org),
            "pending_coordinator_invitations": [
                {
                    "id": str(invitation.id),
                    "email": invitation.invited_email,
                    "expires_at": invitation.expires_at,
                }
                for invitation in coordinator_invitations
            ] if owner_only else [],
            "owner_plan_record": ({
                "plan": owner_plan.plan,
                "status": owner_plan.status,
                "teacher_seats": owner_plan.teacher_seats,
                "starts_at": owner_plan.starts_at,
                "ends_at": owner_plan.ends_at,
            } if owner_plan else None) if owner_only else None,
            "members": [
                {**readable_member(m), "assignment_eligibility": assignment_eligibility(
                    m, teaching_enabled=m.user_id in entitled_teacher_ids)}
                for m in members
            ],
            "classes": [
                {
                    **read_classroom(c, active_roles=active_roles,
                                     entitled_teacher_ids=entitled_teacher_ids),
                    "created_by_id": str(c.created_by_id),
                    # Staff can review existing links that are no longer eligible,
                    # without treating them as available teaching assignments.
                    "assignment_review": [
                        {**readable_user(link.user), "class_role": link.role,
                         "reason": ("Account is inactive." if not link.user.is_active else
                                    "Institution role no longer permits this assignment."
                                    if not institution_role_allows_class_role(active_roles.get(link.user_id), link.role)
                                    else "This teacher requires teaching access.")}
                        for link in c._org_assigned
                        if link.user_id in active_roles and (
                            not link.user.is_active
                            or not institution_role_allows_class_role(active_roles.get(link.user_id), link.role)
                            or (link.role == ClassMembership.Role.TEACHER and link.user_id not in entitled_teacher_ids)
                        )
                    ],
                }
                for c in classes
            ],
            "active_sessions": [{
                "id": str(item.id), "class_id": str(item.classroom_id),
                "class_name": item.classroom.name, "subject": item.classroom.subject,
                "teacher": lesson_teacher_identity(item.started_by), "started_at": item.started_at,
            } for item in live],
            "lessons": [
                read_memory(m, allowed_ids=lesson_resources.get(m.classroom_id, set()))
                for m in recent
            ],
        })


class InstitutionMemberCreateView(PrivateClassroomResponseMixin, APIView):
    @transaction.atomic
    def post(self, request, org_id):
        # Serialize managed teacher grants with invitation acceptance and
        # both platform-staff teacher creation paths before counting seats.
        org = get_object_or_404(
            Institution.objects.select_for_update(), id=org_id, active=True,
        )
        denied = require_staff(request, org)
        if denied:
            return denied
        role = request.data.get("role")
        if role not in (InstitutionMembership.Role.TEACHER,
                        InstitutionMembership.Role.STUDENT,
                        InstitutionMembership.Role.COORDINATOR):
            return Response({"detail": "Choose teacher, student or coordinator."},
                            status=status.HTTP_400_BAD_REQUEST)
        if role == InstitutionMembership.Role.COORDINATOR:
            if staff_membership(request.user, org).role != InstitutionMembership.Role.OWNER:
                return Response({"detail": "Only owners can add coordinators."},
                                status=status.HTTP_403_FORBIDDEN)
            # Leadership access must never be granted through a new managed
            # account whose one-time password is held by the issuing owner.
            # Invite an existing account and let its holder accept instead.
            return Response({
                "detail": "Invite the existing Kakshya account as an academic coordinator. "
                          "They must accept the invitation from their own account.",
            }, status=status.HTTP_400_BAD_REQUEST)
        name = request.data.get("name")
        email = request.data.get("email")
        if not isinstance(name, str) or not 2 <= len(name.strip()) <= 150:
            return Response({"detail": "Enter a full name (2–150 characters)."},
                            status=status.HTTP_400_BAD_REQUEST)
        if not isinstance(email, str):
            return Response({"detail": "Enter a valid email."}, status=status.HTTP_400_BAD_REQUEST)
        email = email.strip().lower()
        if not email and role != InstitutionMembership.Role.STUDENT:
            return Response({"detail": "Teachers and coordinators need an email."},
                            status=status.HTTP_400_BAD_REQUEST)
        if email:
            try:
                validate_email(email)
            except ValidationError:
                return Response({"detail": "Enter a valid email."}, status=status.HTTP_400_BAD_REQUEST)
        if email and User.objects.filter(email__iexact=email).exists():
            return Response({
                "detail": "This email already has a Kakshya account. Ask the person to use their existing account; do not create a duplicate."
            }, status=status.HTTP_409_CONFLICT)
        if role == InstitutionMembership.Role.TEACHER:
            subscription = org.subscriptions.filter(
                status__in=[Subscription.Status.ACTIVE, Subscription.Status.TRIALING],
            ).order_by("-updated_at").first()
            if subscription and org.memberships.filter(
                role=InstitutionMembership.Role.TEACHER, active=True,
            ).count() >= subscription.teacher_seats:
                return Response({"detail": "This institution has reached its teacher seat limit."},
                                status=status.HTTP_409_CONFLICT)
        temporary_password = secrets.token_urlsafe(20)
        try:
            user = User.objects.create_user(
                username=create_username(email or name.strip() + "-" + secrets.token_hex(3)),
                email=email or None, display_name=name.strip(), password=temporary_password,
                must_change_password=True,
            )
        except IntegrityError:
            return Response({"detail": "Account already exists."}, status=status.HTTP_409_CONFLICT)
        member = InstitutionMembership.objects.create(
            institution=org, user=user, role=role,
        )
        if role == InstitutionMembership.Role.TEACHER:
            # Institution-created teacher accounts are delegated teaching
            # access by an approved institution admin. School owners must have
            # approved teaching access before creating an institution.
            TeachingEntitlement.objects.update_or_create(
                user=user, defaults={
                    "enabled": True, "enabled_at": timezone.now(),
                    "granted_by": request.user, "personal_class_creation_allowed": False,
                },
            )
        # Never email plaintext credentials or store them in the org record.
        # Show once to the authorized issuer. Login forces a password change.
        return Response({
            **readable_member(member),
            "temporary_password": temporary_password,
            "login": email or user.username,
            "instruction": "Copy this password now. It will not be displayed again.",
        }, status=status.HTTP_201_CREATED)


class InstitutionMemberDetailView(PrivateClassroomResponseMixin, APIView):
    @transaction.atomic
    def delete(self, request, org_id, member_id):
        # Match the lock order used by daily PIN issuance and staff removal.
        org = get_object_or_404(
            Institution.objects.select_for_update(), id=org_id, active=True,
        )
        denied = require_staff(request, org)
        if denied:
            return denied
        member = get_object_or_404(InstitutionMembership, id=member_id, institution=org)
        if member.role == InstitutionMembership.Role.OWNER:
            return Response({"detail": "An institution owner cannot be removed here."},
                            status=status.HTTP_400_BAD_REQUEST)
        if member.role == InstitutionMembership.Role.COORDINATOR and (
            staff_membership(request.user, org).role != InstitutionMembership.Role.OWNER
        ):
            return Response(status=status.HTTP_403_FORBIDDEN)
        if unfinished_board_turn_exists(organization=org, teacher=member.user):
            return Response(UNFINISHED_BOARD_LESSON, status=status.HTTP_409_CONFLICT)
        from operations.models import AcademicPlan
        # Removing staff must still revoke immediately, including date-only cover.
        from .planning import clock, notice, subjects_for
        from operations.models import AcademicSubject
        if member.role != 'student':
            linked = subjects_for(org)
            for plan in AcademicPlan.objects.filter(section__grade__institution=org):
                dirty = False
                for key, item in plan.changes.items():
                    if key[:10] >= str(clock().date()) and str(member.user_id) in item['teachers']:
                        item['teachers'].remove(str(member.user_id))
                        dirty = True
                        notice(org, 'Routine changed', f'{key[:10]} · Teacher removed', linked.get(item['subject']),
                               item['teachers'])
                if dirty:
                    plan.save(update_fields=['changes'])
            for sub in member.lead_subjects.filter(section__grade__institution=org):
                notice(org, 'Teacher removed', sub.classroom.name + ' · Reassignment pending', sub)
            AcademicSubject.objects.filter(lead=member, section__grade__institution=org).update(
                lead=None, managed_link=None)
        org.academic_revision += 1
        org.save(update_fields=['academic_revision'])
        member.enrollments.all().delete()
        member.active = False
        member.save(update_fields=["active"])
        # Immediately revoke access to this institution's classrooms.
        ClassMembership.objects.filter(
            classroom__organization=org, user=member.user,
        ).update(status=ClassMembership.Status.PAUSED)
        from classroom_access.services import revoke_teacher_pins_for_membership_change
        revoke_teacher_pins_for_membership_change(
            institution=org, teacher=member.user, actor=request.user,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class InstitutionClassListCreateView(PrivateClassroomResponseMixin, APIView):
    @transaction.atomic
    def post(self, request, org_id):
        org = get_object_or_404(Institution.objects.select_for_update(), id=org_id, active=True)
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


class InstitutionClassAssignmentView(PrivateClassroomResponseMixin, APIView):
    @transaction.atomic
    def post(self, request, org_id, class_id):
        # Membership inserts reference a classroom FK. Preauthorize, then
        # lock class before institution and recheck staff authority.
        org = get_object_or_404(Institution, id=org_id, active=True)
        denied = require_staff(request, org)
        if denied:
            return denied
        classroom = get_object_or_404(
            Classroom.objects.select_for_update(), id=class_id, organization=org,
        )
        org = get_object_or_404(Institution.objects.select_for_update(), id=org_id, active=True)
        denied = require_staff(request, org)
        if denied:
            return denied
        if classroom.operational_status != Classroom.OperationalStatus.ACTIVE:
            return Response({"detail": "Classroom changes are unavailable."},
                            status=status.HTTP_409_CONFLICT)
        membership_id = request.data.get("membership_id")
        member = get_object_or_404(
            InstitutionMembership, id=membership_id, institution=org, active=True,
        )
        eligibility = assignment_eligibility(
            member, teaching_enabled=(
                member.role != InstitutionMembership.Role.STUDENT
                and has_teaching_entitlement(member.user)
            ),
        )
        if not eligibility["allowed"]:
            return Response({"detail": eligibility["reason"]},
                            status=status.HTTP_409_CONFLICT)
        role = eligibility["role"]
        link, created = ClassMembership.objects.update_or_create(
            classroom=classroom, user=member.user,
            defaults={"role": role, "status": ClassMembership.Status.ACTIVE},
        )
        return Response({
            "class_id": str(classroom.id), "member": readable_member(member), "role": role,
        }, status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class InstitutionClassUnassignmentView(PrivateClassroomResponseMixin, APIView):
    @transaction.atomic
    def delete(self, request, org_id, class_id, member_id):
        # Membership inserts reference a classroom FK. Preauthorize, then
        # lock class before institution and recheck staff authority.
        org = get_object_or_404(Institution, id=org_id, active=True)
        denied = require_staff(request, org)
        if denied:
            return denied
        classroom = get_object_or_404(
            Classroom.objects.select_for_update(), id=class_id, organization=org,
        )
        org = get_object_or_404(Institution.objects.select_for_update(), id=org_id, active=True)
        denied = require_staff(request, org)
        if denied:
            return denied
        if classroom.operational_status != Classroom.OperationalStatus.ACTIVE:
            return Response({"detail": "Classroom changes are unavailable."},
                            status=status.HTTP_409_CONFLICT)
        member = get_object_or_404(InstitutionMembership, id=member_id, institution=org)
        if member.role == InstitutionMembership.Role.OWNER and (
            staff_membership(request.user, org).role != InstitutionMembership.Role.OWNER
        ):
            return Response(status=status.HTTP_403_FORBIDDEN)
        if member.user_id == classroom.created_by_id:
            return Response({"detail": "Class creator access cannot be removed here."},
                            status=status.HTTP_400_BAD_REQUEST)
        if member.lead_subjects.filter(classroom=classroom).exists() or member.enrollments.filter(
                section__subjects__classroom=classroom).filter(
                    Q(section__subjects__classroom=classroom, section__subjects__elective=False) |
                    Q(electives__classroom=classroom)).exists():
            return Response({'detail': 'Change this assignment in Academics first.'}, status=409)
        removed_teacher = ClassMembership.objects.filter(
            classroom=classroom, user=member.user,
            role=ClassMembership.Role.TEACHER,
        ).exists()
        if removed_teacher and unfinished_board_turn_exists(
            organization=org, teacher=member.user, classroom=classroom,
        ):
            return Response(UNFINISHED_BOARD_LESSON, status=status.HTTP_409_CONFLICT)
        ClassMembership.objects.filter(classroom=classroom, user=member.user).delete()
        # A code should not reappear after the last class assignment is
        # removed, even if this account is assigned again later the same day.
        if removed_teacher and not ClassMembership.objects.filter(
            classroom__organization=org, user=member.user,
            role=ClassMembership.Role.TEACHER,
            status=ClassMembership.Status.ACTIVE,
            classroom__operational_status=Classroom.OperationalStatus.ACTIVE,
        ).exists():
            from classroom_access.services import revoke_teacher_pins_for_membership_change
            revoke_teacher_pins_for_membership_change(
                institution=org, teacher=member.user, actor=request.user,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class InstitutionLessonDetailView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, org_id, memory_id):
        org = get_object_or_404(Institution, id=org_id, active=True)
        denied = require_staff(request, org)
        if denied:
            return denied
        memory = get_object_or_404(
            ClassMemory.objects.select_related("session__started_by", "classroom"),
            id=memory_id, classroom__organization=org,
        )
        return Response(read_memory(memory, details=True))


def institution_memory_or_403(request, org_id, memory_id):
    """The sole permission boundary for institution Class Memory inspection."""
    org = get_object_or_404(Institution, id=org_id, active=True)
    denied = require_staff(request, org)
    if denied is not None:
        return None, denied
    memory = get_object_or_404(
        ClassMemory.objects.select_related("session__started_by", "classroom"),
        id=memory_id, classroom__organization=org,
    )
    return memory, None


def institution_lesson_resource_or_403(request, org_id, memory_id, resource_id):
    memory, denied = institution_memory_or_403(request, org_id, memory_id)
    if denied is not None:
        return None, denied
    # The resource must be explicitly referenced in THIS committed lesson,
    # which permits precise institutional teaching oversight even if it was
    # labeled private for student/library access. Unpresented private uploads
    # and all personal-class resources must stay inaccessible.
    snapshot = institution_memory_snapshot(memory)
    allowed_ids = {
        str(moment["resource"]["id"])
        for moment in snapshot.get("trace", [])
        if moment.get("kind") == "resource" and isinstance(moment.get("resource"), dict)
        and moment["resource"].get("id")
    }
    if str(resource_id) not in allowed_ids:
        return None, Response(status=status.HTTP_404_NOT_FOUND)
    resource = get_object_or_404(
        Resource.objects.select_related("asset"),
        id=resource_id, classroom=memory.classroom,
    )
    if not valid_resource_asset_provenance(resource):
        # Historical snapshot references are not proof that a mismatched
        # library asset can be replayed or downloaded by institution staff.
        return None, Response(status=status.HTTP_404_NOT_FOUND)
    return resource, None


class InstitutionMemoryReplayView(PrivateClassroomResponseMixin, APIView):
    """Read-only institution teaching record with actually presented ink and boards."""

    def get(self, request, org_id, memory_id):
        memory, denied = institution_memory_or_403(request, org_id, memory_id)
        if denied is not None:
            return denied
        payload = ClassMemorySerializer(memory).data
        payload["snapshot"] = institution_memory_snapshot(memory)
        payload["class_name"] = memory.classroom.name
        payload["subject"] = memory.classroom.subject
        payload["teacher_name"] = memory.session.started_by.display_name or memory.session.started_by.username
        return Response(payload)


def institution_material_recheck(request, org_id, memory_id, resource_id, resource):
    expected = _institution_material_registration(resource)

    def verify():
        current, denied = institution_lesson_resource_or_403(
            request, org_id, memory_id, resource_id,
        )
        if denied is not None:
            if denied.status_code == status.HTTP_403_FORBIDDEN:
                raise PermissionDenied("Institution access denied.")
            raise NotFound("Teaching material unavailable.")
        if _institution_material_registration(current) != expected:
            raise NotFound("Teaching material changed. Reopen the lesson.")
    return verify


def institution_storage_failure(exc):
    status_code, payload = storage_read_failure(exc)
    return Response(payload, status=status_code)


class InstitutionMemoryResourcePreviewView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, org_id, memory_id, resource_id):
        resource, denied = institution_lesson_resource_or_403(
            request, org_id, memory_id, resource_id,
        )
        if denied is not None:
            return denied
        verify = institution_material_recheck(request, org_id, memory_id, resource_id, resource)
        if resource.kind == Resource.Kind.LINK:
            verify()
            return Response({
                "resource_id": str(resource.id), "name": resource.name,
                "kind": "link", "page_count": 1, "source_url": resource.source_url,
            })
        try:
            payload = resource_preview_manifest(resource)
        except STORAGE_READ_ERRORS as exc:
            return institution_storage_failure(exc)
        except (ValueError, zipfile.BadZipFile):
            return Response({"detail": "Teaching material could not be previewed."}, status=422)
        except Exception:
            return Response({"detail": "Teaching material preview failed."}, status=422)
        # Use the SAME institution and saved-lesson permission check for
        # every PDF/image request and every embedded PowerPoint image.
        base = (
            f"/api/institutions/{org_id}/memories/{memory_id}/"
            f"resources/{resource_id}/"
        )
        if payload.get("file_url"):
            payload["file_url"] = base + (
                "rendered/" if payload.get("rendered") and payload.get("source_kind") == "pptx"
                else "file/"
            )
        for slide in payload.get("slides") or []:
            for element in slide.get("elements") or []:
                if element.get("type") == "image" and element.get("src"):
                    from urllib.parse import urlsplit
                    from urllib.parse import parse_qs, urlencode
                    params = parse_qs(urlsplit(element["src"]).query)
                    path = (params.get("path") or [""])[0]
                    element["src"] = base + "pptx-media/?" + urlencode({"path": path})
        verify()
        return Response(payload)


class InstitutionMemoryResourceFileView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, org_id, memory_id, resource_id):
        resource, denied = institution_lesson_resource_or_403(
            request, org_id, memory_id, resource_id,
        )
        if denied is not None:
            return denied
        if not resource.asset_id or not resource.asset.file:
            return Response(status=404)
        verify = institution_material_recheck(request, org_id, memory_id, resource_id, resource)
        content_type, attachment = safe_asset_delivery(resource.asset, resource.kind)
        try:
            response = open_file_response(
                resource.asset.file, as_attachment=attachment, filename=resource.asset.original_name,
                content_type=content_type, verify=verify,
            )
        except STORAGE_READ_ERRORS as exc:
            return institution_storage_failure(exc)
        response["Cache-Control"] = "private, no-store"
        if content_type == "application/pdf" and not attachment:
            response["X-Frame-Options"] = "SAMEORIGIN"
        return response


class InstitutionMemoryRenderedPdfView(PrivateClassroomResponseMixin, APIView):
    """Recheck oversight membership and the original recorded-resource scope."""

    def get(self, request, org_id, memory_id, resource_id):
        resource, denied = institution_lesson_resource_or_403(
            request, org_id, memory_id, resource_id,
        )
        if denied is not None:
            return denied
        if (resource.kind != Resource.Kind.PPTX or not resource.asset_id
                or not resource.asset.rendered_pdf
                or not resource.asset.rendered_pdf_source_sha256):
            return Response(status=404)
        verify = institution_material_recheck(request, org_id, memory_id, resource_id, resource)
        try:
            response = open_file_response(
                resource.asset.rendered_pdf, as_attachment=False,
                filename="presentation.pdf", content_type="application/pdf", verify=verify,
            )
        except STORAGE_READ_ERRORS as exc:
            return institution_storage_failure(exc)
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        response["X-Frame-Options"] = "SAMEORIGIN"
        return response


class InstitutionMemoryPptxMediaView(PrivateClassroomResponseMixin, APIView):
    def get(self, request, org_id, memory_id, resource_id):
        resource, denied = institution_lesson_resource_or_403(
            request, org_id, memory_id, resource_id,
        )
        if denied is not None:
            return denied
        if resource.kind != Resource.Kind.PPTX:
            return Response(status=404)
        verify = institution_material_recheck(request, org_id, memory_id, resource_id, resource)
        try:
            data, content_type = pptx_media_bytes(
                resource, request.query_params.get("path", ""),
            )
        except STORAGE_READ_ERRORS as exc:
            return institution_storage_failure(exc)
        except (KeyError, zipfile.BadZipFile):
            return Response(status=404)
        except ValueError:
            return Response({"detail": "Presentation media exceeds safety limits."}, status=422)
        verify()
        response = HttpResponse(data, content_type=content_type)
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response


class InstitutionAcademicsView(PrivateClassroomResponseMixin, APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, org_id):
        org = get_object_or_404(Institution, id=org_id, active=True)
        denied = require_staff(request, org)
        if denied:
            return denied
        if not isinstance(request.data, dict):
            return Response({"detail": "Invalid change."}, status=400)
        from .planning import ACTIONS
        if request.data.get('action') in ACTIONS + ('enroll',):
            # Lock in the same order as board claims and classroom assignment.
            list(Classroom.objects.select_for_update().filter(
                organization=org, academic_subject__isnull=False
            ).order_by('pk').values_list('pk', flat=True))
        classes = lock_classes(org, request.data)
        org = get_object_or_404(Institution.objects.select_for_update(), id=org_id, active=True)
        denied = require_staff(request, org)
        if denied:
            return denied
        if request.data.get("revision") != org.academic_revision:
            return Response({"detail": "Academics changed. Refresh before editing."}, status=409)
        result = apply_change(org, request.user, request.data, classes)
        org.academic_revision += 1
        org.save(update_fields=["academic_revision"])
        return Response({**result, "revision": org.academic_revision})
