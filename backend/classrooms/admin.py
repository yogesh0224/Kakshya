from django.contrib import admin

from .models import Classroom, ClassJoinRequest, ClassMembership, Resource, ResourceAsset


@admin.register(Classroom)
class ClassroomAdmin(admin.ModelAdmin):
    list_display = ("name", "subject", "institution", "class_code", "created_by", "created_at")
    search_fields = ("name", "subject", "institution", "class_code", "created_by__email")


@admin.register(ClassMembership)
class ClassMembershipAdmin(admin.ModelAdmin):
    list_display = ("classroom", "user", "role", "status", "joined_at")
    list_filter = ("role", "status")
    search_fields = ("classroom__name", "user__display_name", "user__email")


@admin.register(ClassJoinRequest)
class ClassJoinRequestAdmin(admin.ModelAdmin):
    list_display = ("classroom", "user", "status", "method", "requested_at", "resolved_at")
    list_filter = ("status", "method")
    search_fields = ("classroom__name", "user__display_name", "user__email")


@admin.register(ResourceAsset)
class ResourceAssetAdmin(admin.ModelAdmin):
    list_display = ("original_name", "kind", "uploaded_by", "size_bytes", "created_at")
    list_filter = ("kind",)
    search_fields = ("original_name", "uploaded_by__display_name", "uploaded_by__email")


@admin.register(Resource)
class ResourceAdmin(admin.ModelAdmin):
    list_display = ("name", "classroom", "kind", "visibility", "uploaded_by", "created_at")
    list_filter = ("kind", "visibility")
    search_fields = ("name", "classroom__name", "uploaded_by__display_name", "uploaded_by__email")
