"""Single access boundary for personal and institution-owned classrooms."""
from django.db.models import F, Q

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
