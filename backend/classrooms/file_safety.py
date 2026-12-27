"""Bounded format checks for untrusted classroom documents.

These checks reduce parsing and decompression risk, but are not a substitute
for malware scanning, worker isolation or an upload size limit at the proxy.
"""
import posixpath
import re
import stat
import struct
import unicodedata
import zipfile
import zlib
from pathlib import PurePosixPath
from xml.etree import ElementTree as ET

from django.conf import settings


IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
PPTX_MEDIA_SUFFIXES = IMAGE_SUFFIXES
MAX_PNG_DIMENSION = 16384
MAX_PNG_PIXELS = 40_000_000


P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main"
R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"


class BoundedTreeBuilder(ET.TreeBuilder):
    """OOXML does not require DTDs. Bound tree complexity before allocation."""
    def __init__(self):
        super().__init__()
        self.nodes = self.depth = 0

    def doctype(self, name, pubid, system):
        raise ValueError("PowerPoint XML document types are unsupported.")

    def start(self, tag, attrs):
        self.nodes += 1
        self.depth += 1
        if self.nodes > 100000 or self.depth > 100:
            raise ValueError("PowerPoint XML exceeds the complexity limit.")
        return super().start(tag, attrs)

    def end(self, tag):
        self.depth -= 1
        return super().end(tag)


def parse_pptx_xml(data):
    return ET.fromstring(data, parser=ET.XMLParser(target=BoundedTreeBuilder()))


def presentation_slide_paths(reader, presentation, archive_names):
    """Limit logical slide order as well as physical ZIP members."""
    maximum = getattr(settings, "KAKSHYA_PPTX_MAX_SLIDES", 300)
    slide_list = presentation.find(f"{{{P_NS}}}sldIdLst")
    paths = []
    if slide_list is not None:
        ids = [node.get(f"{{{R_NS}}}id", "") for node in slide_list.findall(f"{{{P_NS}}}sldId")]
        if len(ids) > maximum or len(ids) != len(set(ids)):
            raise ValueError("PowerPoint exceeds the slide limit or repeats slide references.")
        try:
            rels = parse_pptx_xml(reader.read("ppt/_rels/presentation.xml.rels"))
        except FileNotFoundError:
            rels = None
        targets = {}
        if rels is not None:
            for rel in rels.findall(f"{{{REL_NS}}}Relationship"):
                if rel.get("TargetMode", "").lower() == "external":
                    continue
                key = rel.get("Id", "")
                if key in targets:
                    raise ValueError("PowerPoint repeats relationship identifiers.")
                target = rel.get("Target", "")
                targets[key] = posixpath.normpath(target.lstrip("/") if target.startswith("/")
                                                  else posixpath.join("ppt", target))
        names = set(archive_names)
        for key in ids:
            target = targets.get(key, "")
            if target.startswith("ppt/slides/") and target.endswith(".xml") and target in names:
                paths.append(target)
        if ids and len(paths) != len(ids):
            raise ValueError("PowerPoint contains an invalid slide reference.")
    if not paths:
        paths = sorted(
            (name for name in archive_names if re.fullmatch(r"ppt/slides/slide\d+\.xml", name)),
            key=lambda name: int(re.search(r"(\d+)", name).group(1)),
        )
    if len(paths) > maximum or len(paths) != len(set(paths)):
        raise ValueError("PowerPoint exceeds the slide limit or repeats slide targets.")
    return paths


def image_signature_matches(magic, suffix):
    if suffix == ".png":
        return magic.startswith(b"\x89PNG\r\n\x1a\n")
    if suffix in (".jpg", ".jpeg"):
        return magic.startswith(b"\xff\xd8\xff")
    if suffix == ".webp":
        return magic.startswith(b"RIFF") and magic[8:12] == b"WEBP"
    if suffix == ".gif":
        return magic.startswith((b"GIF87a", b"GIF89a"))
    return False


def _validate_png_header(header):
    """Check the fixed IHDR without decoding untrusted compressed pixels."""
    if (len(header) != 33 or not image_signature_matches(header, ".png")
            or header[8:16] != b"\x00\x00\x00\x0dIHDR"):
        raise ValueError("Uploaded PNG has an invalid image header.")
    if zlib.crc32(header[12:29]) != struct.unpack(">I", header[29:33])[0]:
        raise ValueError("Uploaded PNG has an invalid image header checksum.")
    width, height, depth, color, compression, filtering, interlace = struct.unpack(
        ">IIBBBBB", header[16:29]
    )
    valid_depths = {0: (1, 2, 4, 8, 16), 2: (8, 16), 3: (1, 2, 4, 8),
                    4: (8, 16), 6: (8, 16)}
    if (depth not in valid_depths.get(color, ()) or compression != 0
            or filtering != 0 or interlace not in (0, 1)):
        raise ValueError("Uploaded PNG has unsupported image header fields.")
    if (not 0 < width <= MAX_PNG_DIMENSION or not 0 < height <= MAX_PNG_DIMENSION
            or width * height > MAX_PNG_PIXELS):
        raise ValueError("Uploaded PNG exceeds the permitted image dimensions.")


def safe_upload_filename(name):
    """Do not allow a stored filename to disguise its extension or path."""
    return bool(name) and not any(
        unicodedata.category(char) == "Cc" or char in "\\/:"
        or char in "\u061c\u200e\u200f" or "\u202a" <= char <= "\u202e"
        or "\u2066" <= char <= "\u2069"
        for char in name
    )


def _reject_active_pptx_parts(reader, archive_names):
    """New uploads only: reject macros, controls and embedded object packages.

    Check conventional part names and declarations so simply renaming a
    prohibited part does not bypass this policy. No relationships are fetched.
    """
    message = "Remove macros, ActiveX and embedded objects from the presentation."
    relationship_types = {
        "oleobject", "package", "control", "activexcontrol", "activexcontrolbinary",
        "vbaproject", "vbadata",
    }
    for name in archive_names:
        part = name.casefold()
        if (part.startswith(("ppt/activex/", "ppt/embeddings/"))
                or part.rsplit("/", 1)[-1] in {"vbaproject.bin", "vbadata.xml"}):
            raise ValueError(message)
        if part == "[content_types].xml":
            tree = parse_pptx_xml(reader.read(name))
            for node in tree:
                kind = node.get("ContentType", "").casefold()
                if any(marker in kind for marker in (
                    "macroenabled", "vbaproject", "vbadata", "activex", "oleobject",
                )):
                    raise ValueError(message)
        elif part.endswith(".rels"):
            tree = parse_pptx_xml(reader.read(name))
            for node in tree:
                kind = node.get("Type", "").casefold().rstrip("/").rsplit("/", 1)[-1]
                if kind in relationship_types:
                    raise ValueError(message)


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
    normalized_names = set()
    total = 0
    slides = 0
    for item in infos:
        name = item.filename
        parts = name.removesuffix("/").split("/")
        normalized = name.removesuffix("/").casefold()
        unix_type = stat.S_IFMT(item.external_attr >> 16)
        if (
            not name or name.startswith("/") or "\\" in name
            or any(part in ("", ".", "..") or ":" in part for part in parts)
            or normalized in normalized_names or item.orig_filename != name
            or any(unicodedata.category(char) == "Cc" for char in name)
            or unix_type not in (0, stat.S_IFREG, stat.S_IFDIR)
        ):
            raise ValueError("PowerPoint contains an unsafe archive path.")
        names.add(name)
        normalized_names.add(normalized)
        if item.flag_bits & 1:
            raise ValueError("Encrypted PowerPoint entries are unsupported.")
        if item.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
            raise ValueError("Unsupported PowerPoint compression.")
        if item.file_size > max_member:
            raise ValueError("A PowerPoint member exceeds the size limit.")
        if name.lower().endswith((".xml", ".rels")) and item.file_size > max_xml:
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
        payload = self._archive.read(info)
        if media_only and not image_signature_matches(payload[:16], suffix):
            raise ValueError("PowerPoint media does not match its image format.")
        return payload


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
            _validate_png_header(upload.read(33))
            valid = True
        elif suffix in IMAGE_SUFFIXES - {".gif"}:
            valid = image_signature_matches(magic, suffix)
        elif suffix == ".pptx":
            # Reject self-extracting/polyglot files prepended to a ZIP archive.
            valid = magic.startswith(b"PK\x03\x04") and zipfile.is_zipfile(upload)
            upload.seek(0)
            if valid:
                with zipfile.ZipFile(upload) as archive:
                    reader = ValidatedPptxReader(archive)
                    _reject_active_pptx_parts(reader, archive.namelist())
                    # Validate the bounded OOXML root before persisting.
                    xml = reader.read("ppt/presentation.xml")
                    root = parse_pptx_xml(xml)
                    valid = root.tag == (
                        "{http://schemas.openxmlformats.org/presentationml/2006/main}"
                        "presentation"
                    )
                    if valid:
                        presentation_slide_paths(reader, root, archive.namelist())
        else:
            valid = False
        if not valid:
            raise ValueError("Uploaded file content does not match its extension.")
    except (zipfile.BadZipFile, zipfile.LargeZipFile, ET.ParseError, RuntimeError) as exc:
        raise ValueError("Uploaded PowerPoint is invalid or unsupported.") from exc
    finally:
        upload.seek(0)
