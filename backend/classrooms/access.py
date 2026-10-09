from .models import ClassMembership


def active_membership(user, classroom):
    if not user or not user.is_authenticated:
        return None
    return (
        ClassMembership.objects.filter(
            classroom=classroom,
            user=user,
            status=ClassMembership.Status.ACTIVE,
        )
        .select_related("classroom", "user")
        .first()
    )


def active_teacher_membership(user, classroom):
    membership = active_membership(user, classroom)
    if not membership or membership.role != ClassMembership.Role.TEACHER:
        return None
    return membership

def classroom_accepts_changes(classroom):
    return bool(
        classroom
        and classroom.operational_status == classroom.OperationalStatus.ACTIVE
    )

