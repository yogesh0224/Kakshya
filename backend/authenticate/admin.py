from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin

from .models import TeachingEntitlement, User


@admin.register(User)
class UserAdmin(DjangoUserAdmin):
    fieldsets = DjangoUserAdmin.fieldsets + (
        ("Kakshya profile", {"fields": ("display_name",)}),
    )
    add_fieldsets = DjangoUserAdmin.add_fieldsets + (
        ("Kakshya profile", {"fields": ("display_name", "email")}),
    )
    list_display = ("username", "display_name", "email", "is_staff", "is_active")
    search_fields = ("username", "display_name", "email")


@admin.register(TeachingEntitlement)
class TeachingEntitlementAdmin(admin.ModelAdmin):
    list_display = ("user", "enabled", "enabled_at", "granted_by")
    list_filter = ("enabled",)
    search_fields = ("user__display_name", "user__email", "user__username")
