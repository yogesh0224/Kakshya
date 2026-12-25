"""Single access boundary for personal and institution-owned classrooms."""
from django.db.models import Exists, F, OuterRef, Q

from operations.models import InstitutionMembership
from authenticate.access import has_teaching_entitlement
from .models import ClassMembership, Resource


def valid_resource_asset_provenance(resource):
    """Disallow foreign or link-attached assets in old/imported Resource rows.

    New uploads already require owner matching, but historical rows can
    contain mismatched Resource.uploaded_by and ResourceAsset.uploaded_by.
    Missing assets remain readable as legacy *metadata*; file endpoints
    separately refuse to serve bytes without a linked asset.
    """
    return (
        resource.asset_id is None
        or (
            resource.kind != Resource.Kind.LINK
            and resource.asset.uploaded_by_id == resource.uploaded_by_id
        )
    )


def valid_resource_asset_provenance_q():
    """DB equivalent for lists and Class Memory, avoiding per-row queries."""
    return (
        Q(asset__isnull=True)
        | (~Q(kind=Resource.Kind.LINK) & Q(asset__uploaded_by_id=F("uploaded_by_id")))
    )


INSTITUTION_TEACHING_ROLES = (
    InstitutionMembership.Role.TEACHER,
    InstitutionMembership.Role.OWNER,
    InstitutionMembership.Role.COORDINATOR,
    InstitutionMembership.Role.MANAGER,
)


def institution_role_allows_class_role(institution_role, class_role):
    if class_role == ClassMembership.Role.STUDENT:
        return institution_role == InstitutionMembership.Role.STUDENT
    if class_role == ClassMembership.Role.TEACHER:
        return institution_role in INSTITUTION_TEACHING_ROLES
    return False


def visible_roster_entries(memberships):
    """Filter roster subjects after the caller has authorized the viewer.

    Keep the personal roster (including paused students) available for
    management. For managed classes bind BOTH user and institution to
    the same active membership row, even for multi-school accounts.
    """
    roster = InstitutionMembership.objects.filter(
        institution_id=OuterRef("classroom__organization_id"),
        user_id=OuterRef("user_id"),
        institution__active=True,
        active=True,
    )
    students = Q(role=ClassMembership.Role.STUDENT) & Exists(
        roster.filter(role=InstitutionMembership.Role.STUDENT)
    )
    teachers = Q(
        role=ClassMembership.Role.TEACHER,
        user__teaching_entitlement__enabled=True,
    ) & Exists(roster.filter(role__in=INSTITUTION_TEACHING_ROLES))
    managed = Q(
        classroom__organization__isnull=False,
        status=ClassMembership.Status.ACTIVE,
        user__is_active=True,
    ) & (students | teachers)
    return memberships.filter(Q(classroom__organization__isnull=True) | managed)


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


def accessible_teacher_classroom_ids(user):
    """Class IDs whose current teacher role permits Library association metadata.

    A teacher still owns their uploaded bytes after leaving a school, but the
    Library must not disclose the names or identifiers of classrooms they can
    no longer access. Evaluate the same personal/institution role conditions
    as active_teacher_membership in bulk, without one query per uploaded file.
    """
    if not user or not user.is_authenticated or not user.is_active:
        return set()
    assigned = ClassMembership.objects.filter(
        user=user,
        role=ClassMembership.Role.TEACHER,
        status=ClassMembership.Status.ACTIVE,
    ).select_related("classroom__organization")
    institution_roles = dict(InstitutionMembership.objects.filter(
        user=user, active=True, institution__active=True,
    ).values_list("institution_id", "role"))
    entitled = has_teaching_entitlement(user)
    return {
        item.classroom_id for item in assigned
        if not item.classroom.organization_id or (
            entitled
            and item.classroom.organization.active
            and institution_role_allows_class_role(
                institution_roles.get(item.classroom.organization_id),
                ClassMembership.Role.TEACHER,
            )
        )
    }


def active_membership(user, classroom):
    if not user or not user.is_authenticated or not user.is_active:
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
