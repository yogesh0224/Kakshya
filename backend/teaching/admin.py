from django.contrib import admin

from .models import AnnotationDocument, ClassMemory, TeachingMoment, TeachingSession, WhiteboardSheet


@admin.register(TeachingSession)
class TeachingSessionAdmin(admin.ModelAdmin):
    list_display = ("classroom", "started_by", "mode", "status", "started_at", "ended_at")
    list_filter = ("mode", "status")
    search_fields = ("classroom__name", "started_by__display_name", "started_by__email")


@admin.register(WhiteboardSheet)
class WhiteboardSheetAdmin(admin.ModelAdmin):
    list_display = ("session", "name", "position", "client_key", "created_at")
    search_fields = ("name", "client_key", "session__classroom__name")


@admin.register(TeachingMoment)
class TeachingMomentAdmin(admin.ModelAdmin):
    list_display = ("session", "sequence", "kind", "client_key", "created_at")
    list_filter = ("kind",)
    search_fields = ("client_key", "session__classroom__name")


@admin.register(AnnotationDocument)
class AnnotationDocumentAdmin(admin.ModelAdmin):
    list_display = ("session", "target_kind", "target_key", "updated_at")
    list_filter = ("target_kind",)
    search_fields = ("target_key", "session__classroom__name")


@admin.register(ClassMemory)
class ClassMemoryAdmin(admin.ModelAdmin):
    list_display = ("title", "classroom", "committed_by", "created_at")
    search_fields = ("title", "classroom__name", "committed_by__display_name")
