from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin

from .models import TeachingAccessRequest, TeachingEntitlement, User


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


@admin.register(TeachingEntitlement)
class TeachingEntitlementAdmin(admin.ModelAdmin):
    list_display = ("user", "enabled", "enabled_at", "granted_by")
    list_filter = ("enabled",)
    search_fields = ("user__display_name", "user__email", "user__username")

@admin.register(TeachingAccessRequest)
class TeachingAccessRequestAdmin(admin.ModelAdmin):
    list_display = ("user", "status", "teaching_context", "subjects", "requested_at", "resolved_at")
    list_filter = ("status", "teaching_context")
    search_fields = ("user__display_name", "user__email", "subjects", "phone")

