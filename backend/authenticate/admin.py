import uuid

from django.db import transaction
from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin

from .models import EmailVerificationState, TeachingAccessRequest, TeachingEntitlement, User


@admin.register(User)
class UserAdmin(DjangoUserAdmin):
    fieldsets = DjangoUserAdmin.fieldsets + (
        ("Kakshya profile", {"fields": ("display_name", "must_change_password")}),
    )
    add_fieldsets = DjangoUserAdmin.add_fieldsets + (
        ("Kakshya profile", {"fields": ("display_name", "email")}),
    )
    list_display = ("username", "display_name", "email", "must_change_password", "is_staff", "is_active")
    search_fields = ("username", "display_name", "email")

    def save_model(self, request, obj, form, change):
        if change and "is_active" in form.changed_data:
            obj.board_credential_epoch = uuid.uuid4()
        super().save_model(request, obj, form, change)


@admin.register(EmailVerificationState)
class EmailVerificationStateAdmin(admin.ModelAdmin):
    list_display = ("user", "required_for_activation", "verified_at", "pending_email", "last_sent_at")
    readonly_fields = ("user", "required_for_activation", "verified_at", "verified_email", "pending_email", "last_sent_at")
    search_fields = ("user__username", "user__email", "pending_email")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(TeachingEntitlement)
class TeachingEntitlementAdmin(admin.ModelAdmin):
    list_display = ("user", "enabled", "enabled_at", "granted_by")
    list_filter = ("enabled",)
    search_fields = ("user__display_name", "user__email", "user__username")

    @transaction.atomic
    def save_model(self, request, obj, form, change):
        if change and "enabled" in form.changed_data:
            User.objects.filter(pk=obj.user_id).update(board_credential_epoch=uuid.uuid4())
        super().save_model(request, obj, form, change)

@admin.register(TeachingAccessRequest)
class TeachingAccessRequestAdmin(admin.ModelAdmin):
    list_display = ("user", "status", "teaching_context", "subjects", "requested_at", "resolved_at")
    list_filter = ("status", "teaching_context")
    search_fields = ("user__display_name", "user__email", "subjects", "phone")

