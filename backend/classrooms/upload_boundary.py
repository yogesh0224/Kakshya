"""Limit Library multipart uploads before accepting or persisting file parts."""
from django.conf import settings
from django.core.files.uploadhandler import FileUploadHandler, StopUpload
from django.http import JsonResponse


class LibraryUploadLimitHandler(FileUploadHandler):
    def __init__(self, request):
        super().__init__(request)
        self.parts = self.received = 0

    def reject(self, code):
        self.request.library_upload_rejected = code
        raise StopUpload(connection_reset=True)

    def new_file(self, field_name, *args, **kwargs):
        self.parts += 1
        if field_name != "file" or self.parts != 1:
            self.reject(400)
        super().new_file(field_name, *args, **kwargs)

    def receive_data_chunk(self, raw_data, start):
        self.received += len(raw_data)
        if self.received > settings.KAKSHYA_MAX_UPLOAD_BYTES:
            self.reject(413)
        return raw_data

    def file_complete(self, file_size):
        return None


class LibraryUploadBoundaryMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if request.method == "POST" and request.path_info.rstrip("/") == "/api/library/assets":
            length = request.META.get("CONTENT_LENGTH")
            if length:
                if not length.isascii() or not length.isdecimal():
                    return JsonResponse({"detail": "Invalid upload length."}, status=400)
                # Compare decimal strings before int conversion. An enormous
                # length header must not cause an integer-conversion exception.
                digits = length.lstrip("0") or "0"
                maximum = str(settings.KAKSHYA_MAX_UPLOAD_BYTES + 1024 * 1024)
                if len(digits) > len(maximum) or (len(digits) == len(maximum) and digits > maximum):
                    response = JsonResponse({"detail": "Library upload exceeds the size limit."}, status=413)
                    response["Cache-Control"] = "private, no-store"
                    return response
            request.upload_handlers.insert(0, LibraryUploadLimitHandler(request))
        return self.get_response(request)
