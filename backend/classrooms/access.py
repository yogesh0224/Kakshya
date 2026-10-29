"""Single access boundary for personal and institution-owned classrooms."""
from operations.models import InstitutionMembership
from authenticate.access import has_teaching_entitlement
from .models import ClassMembership


def institution_role_allows_class_role(institution_role, class_role):
    if class_role == ClassMembership.Role.STUDENT:
        return institution_role == InstitutionMembership.Role.STUDENT
    if class_role == ClassMembership.Role.TEACHER:
        return institution_role in (
            InstitutionMembership.Role.TEACHER,
            InstitutionMembership.Role.OWNER,
            InstitutionMembership.Role.COORDINATOR,
            InstitutionMembership.Role.MANAGER,
        )
    return False


def institution_member_allowed(classroom, user, role):
    """Independent classes remain unchanged; managed classes require the roster.

    A class role is assigned separately; holding institution staff membership
    alone never grants teaching or student access to all of its classrooms.
    """
    if not classroom.organization_id:
        return True
    if not user or not user.is_authenticated or not classroom.organization.active:
        return False
    if role == ClassMembership.Role.TEACHER and not has_teaching_entitlement(user):
        return False
    members = InstitutionMembership.objects.filter(
        institution_id=classroom.organization_id,
        user=user, active=True,
    ).values_list("role", flat=True)
    return any(institution_role_allows_class_role(value, role) for value in members)


def active_membership(user, classroom):
    if not user or not user.is_authenticated:
        return None
    membership = (
        ClassMembership.objects.filter(
            classroom=classroom,
            user=user,
            status=ClassMembership.Status.ACTIVE,
        )
        .select_related("classroom", "user")
        .first()
    )
    if not membership or not institution_member_allowed(classroom, user, membership.role):
        return None
    return membership


def active_teacher_membership(user, classroom):
    membership = active_membership(user, classroom)
    if not membership or membership.role != ClassMembership.Role.TEACHER:
        return None
    return membership


def classroom_accepts_changes(classroom):
    return bool(
        classroom
        and classroom.operational_status == classroom.OperationalStatus.ACTIVE
        and (not classroom.organization_id or classroom.organization.active)
    )
