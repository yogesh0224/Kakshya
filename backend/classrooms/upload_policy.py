"""Streaming budget for the single-file Library endpoint."""
from django.conf import settings
from django.core.files.uploadhandler import FileUploadHandler, StopUpload


class LibraryUploadLimit(FileUploadHandler):
    def __init__(self, request):
        super().__init__(request)
        self.remaining = settings.KAKSHYA_MAX_UPLOAD_BYTES

    def receive_data_chunk(self, raw_data, start):
        # Count actual bytes across all parts, independent of client metadata.
        self.remaining -= len(raw_data)
        if self.remaining < 0:
            self.request._library_over_limit = True
            raise StopUpload(connection_reset=False)
        return raw_data

    def file_complete(self, file_size):
        return None
