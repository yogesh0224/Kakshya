from .models import TeachingEntitlement


def has_teaching_entitlement(user):
    if not user or not user.is_authenticated:
        return False
    return TeachingEntitlement.objects.filter(user=user, enabled=True).exists()
