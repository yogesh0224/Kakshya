import uuid

from django.db import transaction
from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin
from django.contrib.auth.forms import AdminPasswordChangeForm

from .email_verification import invalidate_email_challenge

from .models import EmailVerificationState, TeachingAccessRequest, TeachingEntitlement, User


class RevocableAdminPasswordChangeForm(AdminPasswordChangeForm):
    @transaction.atomic
    def save(self, commit=True):
        if commit:
            self.user = User.objects.select_for_update().get(pk=self.user.pk)
        user = super().save(commit=commit)
        if commit:
            invalidate_email_challenge(user)
        return user


@admin.register(User)
class UserAdmin(DjangoUserAdmin):
    change_password_form = RevocableAdminPasswordChangeForm
    fieldsets = DjangoUserAdmin.fieldsets + (
        ("Kakshya profile", {"fields": ("display_name", "must_change_password")}),
    )
    add_fieldsets = DjangoUserAdmin.add_fieldsets + (
        ("Kakshya profile", {"fields": ("display_name", "email")}),
    )
    list_display = ("username", "display_name", "email", "must_change_password", "is_staff", "is_active")
    search_fields = ("username", "display_name", "email")

    @transaction.atomic
    def save_model(self, request, obj, form, change):
        if change:
            current = User.objects.select_for_update().get(pk=obj.pk)
            # Preserve sensitive fields edited by another workflow while this
            # form was open. The password is read-only in this form.
            obj.password = current.password
            for field in ("email", "is_active", "is_staff", "is_superuser", "last_login"):
                if field not in form.changed_data:
                    setattr(obj, field, getattr(current, field))
            obj.account_credential_epoch = current.account_credential_epoch
            obj.board_credential_epoch = current.board_credential_epoch
            address_replaced = current.email != obj.email
            access_changed = any(getattr(current, flag) != getattr(obj, flag)
                                 for flag in ("is_active", "is_staff", "is_superuser"))
            if address_replaced or access_changed or set(form.changed_data) & {"groups", "user_permissions"}:
                obj.rotate_account_credentials()
                obj.board_credential_epoch = uuid.uuid4()
                invalidate_email_challenge(obj, address_replaced=address_replaced)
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

