"""Read-only, current-teacher class resources on a restricted room board.

A daily PIN is never a Django personal login. These endpoints can only read
resources uploaded *by the current teaching-turn owner to this exact class*.
Every request rechecks the room/lobby cookie, assignment, shift, handoff and
current daily PIN generation. There are no upload, mutation, or account APIs.
"""
import mimetypes
import zipfile
from urllib.parse import quote
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.core.exceptions import PermissionDenied
from django.db.models import Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response

from classrooms.access import classroom_accepts_changes
from classrooms.models import Resource
from classrooms.previews import pptx_media_bytes, resource_preview_manifest
from classrooms.private_storage import STORAGE_READ_ERRORS, open_file_response, storage_read_failure

from .lobby_views import ClassOnlyAPIView, RestrictedBoardAPIView, no_store_response
from .models import IndependentBoardPass
from .models import ClassShift, ShiftTeacherPinUse, ShiftTeachingState, TeacherDailyPin
from .teaching_services import _require_board_binding, nepal_day
from .services import eligible_teacher
from .teaching_views import _board_session


def current_board_material_owner(*, shift_id, board, now=None,
                                 allow_finalization=False, include_state=False):
    """Authorize every read against the *current*, not a remembered, PIN turn."""
    now = now or timezone.now()
    shift = get_object_or_404(
        ClassShift.objects.select_related("classroom__organization"),
        pk=shift_id,
    )
    inside_shift = shift.opens_at <= now < shift.closes_at
    # Finish & hand over may legitimately run seconds/minutes after the
    # scheduled end. Its final checkpoint must not lose Class Memory.
    # This narrow server-only flag is used by the finish endpoint alone;
    # normal materials, reads and periodic checkpoints remain time-bound.
    overtime_finish = (
        allow_finalization and now >= shift.closes_at and now >= shift.opens_at
    )
    if shift.status != ClassShift.Status.ACTIVE or not (
        inside_shift or overtime_finish
    ):
        raise PermissionDenied("No active teaching turn on this board.")
    try:
        local_date = now.astimezone(ZoneInfo(shift.timezone_name)).date()
    except (ZoneInfoNotFoundError, ValueError, TypeError):
        raise PermissionDenied("Invalid shift timezone.")
    if local_date != shift.local_date or nepal_day(now) != shift.local_date:
        raise PermissionDenied("This teacher's daily access has expired.")
    if not classroom_accepts_changes(shift.classroom):
        raise PermissionDenied("This class is not available.")

    state = ShiftTeachingState.objects.select_related("current_teacher").filter(
        shift=shift,
    ).first()
    if not state or not state.current_teacher_id or not state.started_at:
        raise PermissionDenied("Start your teaching turn using your daily PIN.")
    _require_board_binding(state, now=now, **board)
    teacher = state.current_teacher
    if not eligible_teacher(teacher, shift.classroom):
        raise PermissionDenied("This teacher is no longer assigned to this class.")

    issued = TeacherDailyPin.objects.filter(
        institution_id=shift.classroom.organization_id,
        teacher=teacher,
        local_date=shift.local_date,
        revoked_at__isnull=True,
    ).first()
    if not issued:
        raise PermissionDenied("The daily PIN has been revoked.")
    # Revoking or rotating the PIN stops further file reads immediately.
    proof = ShiftTeacherPinUse.objects.filter(
        shift=shift, classroom=shift.classroom, teacher=teacher,
        local_date=shift.local_date, pin_generation=issued.generation,
        **({"room_id": board["room_session"].room_id}
           if board.get("room_session") is not None else {"room__isnull": True}),
    ).exists()
    if not proof:
        raise PermissionDenied("This teaching turn has no valid daily PIN claim.")
    # The materials receipt uses the very same authorized state, rather
    # than a second lookup that could see a subsequent teaching turn.
    return (shift, teacher, state) if include_state else (shift, teacher)


def board_owned_resources(shift, teacher):
    # Only resources deliberately shared with this class for presentation
    # or class viewing. Teacher-private class attachments and the entire
    # personal Library must never appear on a public smartboard. An explicit
    # Resource row links the uploaded asset to this particular class.
    return Resource.objects.filter(
        classroom=shift.classroom, uploaded_by=teacher,
        visibility__in=(Resource.Visibility.CLASS_VISIBLE,
                        Resource.Visibility.PRESENT_ONLY),
    ).filter(
        Q(kind=Resource.Kind.LINK, asset__isnull=True) |
        (~Q(kind=Resource.Kind.LINK) & Q(asset__uploaded_by=teacher))
    ).select_related("asset").order_by("created_at")


def _resource_or_denied(shift, teacher, resource_id):
    resource = get_object_or_404(
        Resource.objects.select_related("asset"), pk=resource_id,
    )
    if resource.classroom_id != shift.classroom_id or (
        resource.uploaded_by_id != teacher.pk
    ) or resource.visibility not in (
        Resource.Visibility.CLASS_VISIBLE, Resource.Visibility.PRESENT_ONLY,
    ) or (
        resource.kind == Resource.Kind.LINK and resource.asset_id is not None
    ) or (
        resource.kind != Resource.Kind.LINK and (
            not resource.asset_id or resource.asset.uploaded_by_id != teacher.pk
        )
    ):
        raise PermissionDenied("This material is not available to the active teacher.")
    return resource


def _base_path(shift, resource):
    scope = "independent" if isinstance(shift, IndependentBoardPass) else "shifts"
    return (f"/api/classroom-access/{scope}/{shift.pk}/teaching/"
            f"materials/{resource.pk}/")


def _file_headers(response):
    response["Cache-Control"] = "private, no-store"
    response["Pragma"] = "no-cache"
    response["X-Content-Type-Options"] = "nosniff"
    return response


def _material_identity(resource):
    # Exact stored registration, not a hash of provider bytes. No storage
    # reads or extra queries for the already select_related asset.
    asset = resource.asset if resource.asset_id else None
    return (
        resource.pk, resource.kind, resource.asset_id,
        asset.file.name if asset else None,
        asset.rendered_pdf.name if asset else None,
        asset.rendered_pdf_source_sha256 if asset else None,
        resource.source_url if resource.kind == Resource.Kind.LINK else None,
    )


class BoardMaterialAPIView(ClassOnlyAPIView):
    independent = False

    def initial(self, request, *args, **kwargs):
        if self.independent:
            return RestrictedBoardAPIView.initial(self, request, *args, **kwargs)
        return super().initial(request, *args, **kwargs)

    def owner(self, request, shift_id):
        if self.independent:
            from .independent import board_access
            grant = board_access(request, shift_id)
            return grant, grant.teacher, grant.session
        return current_board_material_owner(
            shift_id=shift_id, board=_board_session(request), include_state=True,
        )

    def finalize_response(self, request, response, *args, **kwargs):
        # Include DRF-generated 403/404/405 and other error responses.
        return _file_headers(super().finalize_response(request, response, *args, **kwargs))

    def material(self, request, shift_id, resource_id):
        shift, teacher, state = self.owner(request, shift_id)
        resource = _resource_or_denied(shift, teacher, resource_id)
        return shift, teacher, state, resource

    def material_recheck(self, request, shift_id, resource_id, teacher, state, resource):
        # Capture the initial turn and storage registration before I/O.
        expected = (teacher.pk, state.started_at, _material_identity(resource))

        def verify():
            _, current_teacher, current_state, current_resource = self.material(
                request, shift_id, resource_id,
            )
            current = (
                current_teacher.pk, current_state.started_at,
                _material_identity(current_resource),
            )
            if current != expected:
                raise PermissionDenied("This material belongs to a previous turn or has changed.")
        return verify


class BoardTeacherMaterialsView(BoardMaterialAPIView):
    def get(self, request, shift_id):
        shift, teacher, state = self.owner(request, shift_id)
        return no_store_response({
            "shift_id": str(shift.pk),
            "class_id": str(shift.classroom_id),
            "teacher_id": str(teacher.pk),
            "teaching_started_at": state.started_at,
            "materials": [{
                "id": str(item.pk),
                "name": item.name,
                "kind": item.kind,
                "visibility": item.visibility,
            } for item in board_owned_resources(shift, teacher)],
            # Deliberately no original asset ID, storage key, uploader email,
            # account token or link to the teacher's Library.
        })


class BoardMaterialPreviewView(BoardMaterialAPIView):
    def get(self, request, shift_id, resource_id):
        shift, teacher, state, resource = self.material(request, shift_id, resource_id)
        verify = self.material_recheck(request, shift_id, resource_id, teacher, state, resource)
        receipt = {
            "shift_id": str(shift.pk),
            "teacher_id": str(teacher.pk),
            "teaching_started_at": state.started_at,
            "resource_id": str(resource.pk),
        }
        if resource.kind == Resource.Kind.LINK:
            verify()
            return no_store_response({
                **receipt, "name": resource.name,
                "kind": "link", "page_count": 1,
                "source_url": resource.source_url,
            })
        try:
            payload = resource_preview_manifest(resource)
        except STORAGE_READ_ERRORS as exc:
            status_code, payload = storage_read_failure(exc)
            return no_store_response(payload, status_code)
        except (ValueError, zipfile.BadZipFile):
            return no_store_response({"detail": "Material preview is invalid."}, status.HTTP_422_UNPROCESSABLE_ENTITY)
        except Exception:
            return no_store_response({"detail": "Material preview could not be prepared."}, status.HTTP_422_UNPROCESSABLE_ENTITY)

        base = _base_path(shift, resource)
        if payload.get("rendered"):
            payload["file_url"] = base + "rendered/"
        elif resource.kind in (Resource.Kind.PDF, Resource.Kind.IMAGE):
            payload["file_url"] = base + "file/"
        else:
            payload["file_url"] = ""

        # pptx_manifest() builds personal-account media URLs. Replace every
        # one with board-session-scoped URLs, including embedded slide images.
        if resource.kind == Resource.Kind.PPTX:
            for slide in payload.get("slides", []):
                for element in slide.get("elements", []):
                    if element.get("type") == "image":
                        media_path = element.get("mediaPath")
                        if not isinstance(media_path, str) or not media_path.startswith("ppt/media/"):
                            return no_store_response(
                                {"detail": "Material preview contains invalid media."},
                                status.HTTP_422_UNPROCESSABLE_ENTITY,
                            )
                        element["src"] = (
                            base + "pptx-media/?path=" +
                            quote(media_path, safe="/")
                        )
        # Parsing may take time. Recheck the board and the resource before
        # returning a manifest; never rebind a stale preview to a new turn.
        verify()
        payload.update(receipt)
        return no_store_response(payload)


class BoardMaterialFileView(BoardMaterialAPIView):
    def get(self, request, shift_id, resource_id):
        _, teacher, state, resource = self.material(request, shift_id, resource_id)
        verify = self.material_recheck(request, shift_id, resource_id, teacher, state, resource)
        if (resource.kind not in (Resource.Kind.PDF, Resource.Kind.IMAGE)
                or not resource.asset_id or not resource.asset.file):
            return no_store_response({"detail": "File unavailable."}, status.HTTP_404_NOT_FOUND)
        mime, _ = mimetypes.guess_type(resource.asset.original_name)
        try:
            response = open_file_response(
                resource.asset.file, content_type=mime or "application/octet-stream",
                as_attachment=False, filename=resource.asset.original_name, verify=verify,
            )
        except STORAGE_READ_ERRORS as exc:
            status_code, payload = storage_read_failure(exc)
            return no_store_response(payload, status_code)
        if resource.kind == Resource.Kind.PDF:
            response["X-Frame-Options"] = "SAMEORIGIN"
        return _file_headers(response)


class BoardMaterialRenderedView(BoardMaterialAPIView):
    def get(self, request, shift_id, resource_id):
        _, teacher, state, resource = self.material(request, shift_id, resource_id)
        verify = self.material_recheck(request, shift_id, resource_id, teacher, state, resource)
        if (resource.kind != Resource.Kind.PPTX or not resource.asset_id
                or not resource.asset.rendered_pdf
                or not resource.asset.rendered_pdf_source_sha256):
            return no_store_response({"detail": "Rendered file unavailable."}, status.HTTP_404_NOT_FOUND)
        try:
            response = open_file_response(resource.asset.rendered_pdf, content_type="application/pdf",
                                          verify=verify)
        except STORAGE_READ_ERRORS as exc:
            status_code, payload = storage_read_failure(exc)
            return no_store_response(payload, status_code)
        response["Content-Disposition"] = 'inline; filename="presentation.pdf"'
        response["X-Frame-Options"] = "SAMEORIGIN"
        return _file_headers(response)


class BoardMaterialMediaView(BoardMaterialAPIView):
    def get(self, request, shift_id, resource_id):
        _, teacher, state, resource = self.material(request, shift_id, resource_id)
        verify = self.material_recheck(request, shift_id, resource_id, teacher, state, resource)
        if resource.kind != Resource.Kind.PPTX:
            return no_store_response({"detail": "Media unavailable."}, status.HTTP_404_NOT_FOUND)
        try:
            payload, mime = pptx_media_bytes(resource, request.query_params.get("path", ""))
        except STORAGE_READ_ERRORS as exc:
            status_code, payload = storage_read_failure(exc)
            return no_store_response(payload, status_code)
        except (KeyError, zipfile.BadZipFile):
            return no_store_response({"detail": "Media unavailable."}, status.HTTP_404_NOT_FOUND)
        except ValueError:
            return no_store_response({"detail": "Invalid presentation media."}, status.HTTP_422_UNPROCESSABLE_ENTITY)
        verify()
        return _file_headers(HttpResponse(payload, content_type=mime))
