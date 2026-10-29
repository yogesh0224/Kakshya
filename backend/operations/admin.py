from django.contrib import admin

from .models import AdminAuditEvent, Institution, InstitutionMembership, Subscription, SupportCase


@admin.register(SupportCase)
class SupportCaseAdmin(admin.ModelAdmin):
    list_display = ("subject", "category", "status", "created_by", "assigned_to", "created_at", "resolved_at")
    list_filter = ("category", "status")
    search_fields = ("subject", "message", "created_by__display_name", "created_by__email", "classroom__name")


@admin.register(AdminAuditEvent)
class AdminAuditEventAdmin(admin.ModelAdmin):
    list_display = ("created_at", "actor", "action", "target_type", "target_id", "summary")
    list_filter = ("action", "target_type")
    search_fields = ("actor__display_name", "actor__email", "summary", "target_id")
    readonly_fields = ("actor", "action", "target_type", "target_id", "summary", "metadata", "created_at")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

@admin.register(Institution)
class InstitutionAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "contact_email", "active", "created_at")
    list_filter = ("active",)
    search_fields = ("name", "code", "contact_email")


@admin.register(InstitutionMembership)
class InstitutionMembershipAdmin(admin.ModelAdmin):
    list_display = ("institution", "user", "role", "active", "joined_at")
    list_filter = ("role", "active")
    search_fields = ("institution__name", "user__display_name", "user__email", "user__username")


@admin.register(Subscription)
class SubscriptionAdmin(admin.ModelAdmin):
    list_display = ("__str__", "plan", "status", "teacher_seats", "starts_at", "ends_at", "managed_by")
    list_filter = ("plan", "status")
    search_fields = ("user__display_name", "user__email", "institution__name", "institution__code")

