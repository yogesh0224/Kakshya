"""Synthetic paired recovery fixture, for disposable local/CI PostgreSQL only."""
import hashlib
import io
import os
from pathlib import Path
import re
import sys
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "kakshya.settings")

# Refuse before Django loads dotenv or opens any connection.
if (
    os.environ.get("KAKSHYA_RECOVERY_REHEARSAL") != "1"
    or os.environ.get("KAKSHYA_DATABASE_BACKEND") != "postgresql"
    or os.environ.get("POSTGRES_HOST") not in {"127.0.0.1", "localhost", "::1"}
    or not re.fullmatch(r"kakshya_(test|restore_[0-9_]+)", os.environ.get("POSTGRES_DB", ""))
    or os.environ.get("KAKSHYA_STORAGE_BACKEND") != "local"
    or os.environ.get("DJANGO_EMAIL_BACKEND") != "django.core.mail.backends.locmem.EmailBackend"
    or os.environ.get("KAKSHYA_REDIS_URL", None) != ""
    or not os.environ.get("KAKSHYA_MEDIA_ROOT")
):
    raise SystemExit("Require explicit isolated recovery settings.")

import django
django.setup()
from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.files.storage import FileSystemStorage, storages
from django.db import connection
from pypdf import PdfWriter
from rest_framework.test import APIClient
from authenticate.models import User, TeachingEntitlement
from classrooms.models import Classroom, ClassMembership, Resource, ResourceAsset
from teaching.models import ClassMemory

if (
    connection.vendor != "postgresql"
    or connection.settings_dict["HOST"] not in {"127.0.0.1", "localhost", "::1"}
    or connection.settings_dict["NAME"] != os.environ["POSTGRES_DB"]
    or not isinstance(storages["default"], FileSystemStorage)
    or settings.EMAIL_BACKEND != "django.core.mail.backends.locmem.EmailBackend"
    or settings.CACHES["default"]["BACKEND"] != "django.core.cache.backends.locmem.LocMemCache"
):
    raise SystemExit("Refusing non-isolated service configuration.")

PASSWORD = "Disposable-Recovery-Only-71!"
INK = [{"id":"recovery-ink", "tool":"pen", "color":"#123456", "width":3,
        "opacity":1, "points":[{"x":20,"y":30},{"x":100,"y":120}]}]


def checked(response, expected):
    if response.status_code != expected:
        raise RuntimeError(f"Expected {expected}, received {response.status_code}")
    return response


def pdf_bytes():
    writer = PdfWriter()
    writer.add_blank_page(width=612, height=792)
    buffer = io.BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


def pptx_bytes():
    # Fixed ZIP timestamps so a second process can verify the exact bytes.
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr(zipfile.ZipInfo("ppt/presentation.xml"),
                         '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>')
    return buffer.getvalue()


def seed():
    if connection.settings_dict["NAME"] != "kakshya_test" or User.objects.exists() or Classroom.objects.exists():
        raise SystemExit("Seed requires an empty disposable source database.")
    root = Path(settings.MEDIA_ROOT)
    if not root.is_dir() or root.is_symlink() or any(root.iterdir()):
        raise SystemExit("Seed requires empty disposable media.")
    users = [User.objects.create_user(username=f"recovery-{role}", email=f"recovery-{role}@example.test",
                                    display_name=f"Recovery {role}", password=PASSWORD)
             for role in ("teacher", "student", "outsider")]
    teacher, student, _ = users
    TeachingEntitlement.objects.create(user=teacher, enabled=True)
    classroom = Classroom.objects.create(name="Recovery marker class", created_by=teacher)
    for user, role in ((teacher, "teacher"), (student, "student")):
        ClassMembership.objects.create(classroom=classroom, user=user, role=role)
    client = APIClient(HTTP_HOST="127.0.0.1")
    client.force_login(teacher)
    asset = checked(client.post("/api/library/assets/", {
        "file": SimpleUploadedFile("recovery.pdf", pdf_bytes(), content_type="application/pdf")
    }, format="multipart"), 201).data
    resource = checked(client.post(f"/api/classes/{classroom.pk}/resources/", {
        "name":"Recovery PDF", "kind":"pdf", "asset_id":asset["id"], "visibility":"class-visible"
    }, format="json"), 201).data
    # Keep a second original and its rendered derivative, plus an old
    # storage-key-only record and an unreferenced file. Nothing is discarded
    # merely because it is absent from the new asset model.
    deck_bytes = pptx_bytes()
    deck = checked(client.post("/api/library/assets/", {
        "file": SimpleUploadedFile("recovery.pptx", deck_bytes)
    }, format="multipart"), 201).data
    deck_asset = ResourceAsset.objects.get(pk=deck["id"])
    deck_asset.rendered_pdf.save("recovery-rendered.pdf", ContentFile(pdf_bytes()), save=False)
    deck_asset.rendered_pdf_source_sha256 = hashlib.sha256(deck_bytes).hexdigest()
    deck_asset.save(update_fields=["rendered_pdf", "rendered_pdf_source_sha256"])
    checked(client.post(f"/api/classes/{classroom.pk}/resources/", {
        "name": "Recovery deck", "kind": "pptx", "asset_id": deck["id"], "visibility": "class-visible"
    }, format="json"), 201)
    store = storages["default"]
    legacy_key = store.save("old-uploads/recovery-legacy.pdf", ContentFile(pdf_bytes()))
    Resource.objects.create(classroom=classroom, uploaded_by=teacher, name="Recovery legacy object",
                            kind="pdf", storage_key=legacy_key)
    if store.save("old-uploads/recovery-unreferenced.pdf", ContentFile(pdf_bytes())) != "old-uploads/recovery-unreferenced.pdf":
        raise RuntimeError("Unexpected synthetic orphan key.")
    rid = resource["id"]
    sid = checked(client.post(f"/api/classes/{classroom.pk}/teaching-sessions/", {
        "mode":"classroom"
    }, format="json"), 201).data["id"]
    checked(client.post(f"/api/teaching-sessions/{sid}/moments/", {
        "kind":"resource", "resource_id":rid, "resource_position":1, "client_key":"recovery-visit"
    }, format="json"), 201)
    checked(client.put(f"/api/teaching-sessions/{sid}/annotations/", {
        "target_kind":"resource", "resource_id":rid, "resource_position":1,
        "expected_revision":0, "strokes":INK
    }, format="json"), 200)
    checked(client.post(f"/api/teaching-sessions/{sid}/end/", {"title":"Recovery lesson"}, format="json"), 201)
    verify()


def verify():
    if User.objects.count() != 3 or Classroom.objects.count() != 1 or ClassMemory.objects.count() != 1:
        raise RuntimeError("Unexpected fixture counts.")
    resource = Resource.objects.get(name="Recovery PDF")
    memory = ClassMemory.objects.get(title="Recovery lesson")
    expected_hash = hashlib.sha256(pdf_bytes()).hexdigest()
    deck = Resource.objects.get(name="Recovery deck")
    legacy = Resource.objects.get(name="Recovery legacy object")
    with deck.asset.file.open("rb") as handle:
        if handle.read() != pptx_bytes():
            raise RuntimeError("Restored deck bytes changed.")
    for key in (legacy.storage_key, "old-uploads/recovery-unreferenced.pdf"):
        with storages["default"].open(key, "rb") as handle:
            if handle.read() != pdf_bytes():
                raise RuntimeError("Restored legacy/orphan bytes changed.")
    for role in ("teacher", "student", "outsider"):
        user = User.objects.get(username=f"recovery-{role}")
        if not user.check_password(PASSWORD):
            raise RuntimeError("Restored password verification failed.")
        client = APIClient(HTTP_HOST="127.0.0.1")
        client.force_login(user)
        expected = 403 if role == "outsider" else 200
        file_response = checked(client.get(f"/api/resources/{resource.pk}/file/"), expected)
        lesson = checked(client.get(f"/api/memories/{memory.pk}/"), expected)
        rendered = checked(client.get(f"/api/resources/{deck.pk}/rendered/"), expected)
        if expected == 200:
            try:
                if hashlib.sha256(b"".join(rendered.streaming_content)).hexdigest() != expected_hash:
                    raise RuntimeError("Restored derivative bytes changed.")
                if rendered["Cache-Control"] != "private, no-store":
                    raise RuntimeError("Rendered PDF lost cache protection.")
            finally:
                rendered.close()
        if expected == 200:
            try:
                if hashlib.sha256(b"".join(file_response.streaming_content)).hexdigest() != expected_hash:
                    raise RuntimeError("Restored file bytes changed.")
            finally:
                file_response.close()
            if lesson.data["snapshot"]["annotations"][0]["strokes"] != INK:
                raise RuntimeError("Restored ink changed.")
            checked(client.get(f"/api/resources/{resource.pk}/preview/"), 200)
    print("PASS: synthetic accounts, authorization, exact PDF/deck/derivative/legacy/orphan bytes, preview, class memory and ink")


if __name__ == "__main__":
    if sys.argv[1:] == ["seed"]:
        seed()
    elif sys.argv[1:] == ["verify"]:
        verify()
    else:
        raise SystemExit("Use seed or verify.")
