"""Bounded format checks for untrusted classroom documents.

These checks reduce parsing and decompression risk, but are not a substitute
for malware scanning, worker isolation or an upload size limit at the proxy.
"""
import re
import stat
import zipfile
from pathlib import PurePosixPath
from xml.etree import ElementTree as ET

from django.conf import settings


IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
PPTX_MEDIA_SUFFIXES = IMAGE_SUFFIXES


def validate_pptx_archive(archive):
    """Inspect ZIP metadata BEFORE parsing XML or extracting any member."""
    infos = archive.infolist()
    max_entries = getattr(settings, "KAKSHYA_PPTX_MAX_ENTRIES", 1500)
    if not infos or len(infos) > max_entries:
        raise ValueError("This PowerPoint contains too many archive entries.")

    max_total = getattr(settings, "KAKSHYA_PPTX_MAX_UNCOMPRESSED_BYTES", 100 * 1024 * 1024)
    max_member = getattr(settings, "KAKSHYA_PPTX_MAX_MEMBER_BYTES", 25 * 1024 * 1024)
    max_xml = getattr(settings, "KAKSHYA_PPTX_MAX_XML_BYTES", 4 * 1024 * 1024)
    max_ratio = getattr(settings, "KAKSHYA_PPTX_MAX_RATIO", 500)
    max_slides = getattr(settings, "KAKSHYA_PPTX_MAX_SLIDES", 300)

    names = set()
    total = 0
    slides = 0
    for item in infos:
        name = item.filename
        parts = PurePosixPath(name).parts
        if (
            not name or name.startswith("/") or "\\" in name
            or ".." in parts or any(":" in part for part in parts)
            or name in names or item.orig_filename != name
            or any(ord(char) < 32 for char in name)
            or stat.S_ISLNK(item.external_attr >> 16)
        ):
            raise ValueError("PowerPoint contains an unsafe archive path.")
        names.add(name)
        if item.flag_bits & 1:
            raise ValueError("Encrypted PowerPoint entries are unsupported.")
        if item.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
            raise ValueError("Unsupported PowerPoint compression.")
        if item.file_size > max_member:
            raise ValueError("A PowerPoint member exceeds the size limit.")
        if name.endswith((".xml", ".rels")) and item.file_size > max_xml:
            raise ValueError("PowerPoint XML exceeds the size limit.")
        if item.file_size > max_ratio * max(item.compress_size, 1):
            raise ValueError("PowerPoint compression ratio exceeds the safety limit.")
        total += item.file_size
        if total > max_total:
            raise ValueError("PowerPoint uncompressed content exceeds the safety limit.")
        if re.fullmatch(r"ppt/slides/slide\d+\.xml", name):
            slides += 1
    if "ppt/presentation.xml" not in names:
        raise ValueError("PowerPoint presentation.xml is missing.")
    if slides > max_slides:
        raise ValueError("PowerPoint exceeds the slide limit.")


class ValidatedPptxReader:
    """Read members of one already-validated, read-only open archive.

    Construct a new reader for every archive open. Never reuse it across
    files or requests. Whole-archive validation runs before any member read;
    individual media restrictions and decompression checks remain in force.
    """

    def __init__(self, archive):
        validate_pptx_archive(archive)
        self._archive = archive

    def read(self, path, *, media_only=False):
        try:
            info = self._archive.getinfo(path)
        except KeyError as exc:
            raise FileNotFoundError from exc
        if info.is_dir():
            raise FileNotFoundError
        if media_only:
            suffix = PurePosixPath(path).suffix.lower()
            if not path.startswith("ppt/media/") or suffix not in PPTX_MEDIA_SUFFIXES:
                raise FileNotFoundError
            max_media = getattr(settings, "KAKSHYA_PPTX_MAX_MEDIA_BYTES", 12 * 1024 * 1024)
            if info.file_size > max_media:
                raise ValueError("PowerPoint media exceeds the response limit.")
        return self._archive.read(info)


def safe_pptx_member(archive, path, *, media_only=False):
    """Standalone member reads always validate the entire archive first."""
    return ValidatedPptxReader(archive).read(path, media_only=media_only)


def validate_uploaded_asset(upload, suffix):
    """Reject obvious extension/content mismatches without consuming the file."""
    try:
        upload.seek(0)
        magic = upload.read(16)
        upload.seek(0)
        if suffix == ".pdf":
            valid = magic.startswith(b"%PDF-")
        elif suffix == ".png":
            valid = magic.startswith(b"\x89PNG\r\n\x1a\n")
        elif suffix in (".jpg", ".jpeg"):
            valid = magic.startswith(b"\xff\xd8\xff")
        elif suffix == ".webp":
            valid = magic.startswith(b"RIFF") and magic[8:12] == b"WEBP"
        elif suffix == ".pptx":
            # Reject self-extracting/polyglot files prepended to a ZIP archive.
            valid = magic.startswith(b"PK\x03\x04") and zipfile.is_zipfile(upload)
            upload.seek(0)
            if valid:
                with zipfile.ZipFile(upload) as archive:
                    reader = ValidatedPptxReader(archive)
                    for name in archive.namelist():
                        # Restrict new uploads to passive presentation content.
                        part = name.casefold()
                        if (part.startswith(("ppt/activex/", "ppt/embeddings/"))
                                or part.endswith(("/vbaproject.bin", "/vbadata.xml"))):
                            raise ValueError("Remove macros, ActiveX and embedded objects from the presentation.")
                    # Validate the bounded OOXML root before persisting.
                    xml = reader.read("ppt/presentation.xml")
                    root = ET.fromstring(xml)
                    valid = root.tag == (
                        "{http://schemas.openxmlformats.org/presentationml/2006/main}"
                        "presentation"
                    )
        else:
            valid = False
        if not valid:
            raise ValueError("Uploaded file content does not match its extension.")
    except (zipfile.BadZipFile, zipfile.LargeZipFile, ET.ParseError, RuntimeError) as exc:
        raise ValueError("Uploaded PowerPoint is invalid or unsupported.") from exc
    finally:
        upload.seek(0)
