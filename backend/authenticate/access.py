from .models import TeachingEntitlement


def has_teaching_entitlement(user):
    if not user or not user.is_authenticated:
        return False
    return TeachingEntitlement.objects.filter(user=user, enabled=True).exists()


def can_create_personal_class(user):
    if not user or not user.is_authenticated:
        return False
    return TeachingEntitlement.objects.filter(
        user=user, enabled=True, personal_class_creation_allowed=True,
    ).exists()
