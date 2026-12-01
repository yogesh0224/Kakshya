"""Opt-in, strict local gzip/tar structural inspection. Never extracts members."""
import gzip
import hashlib
import tarfile
import unicodedata
import zlib

from scripts.keop_backup_verify import (
    ARTIFACTS, MAX_ARTIFACT_BYTES, CHUNK, ordinary_file,
)

BLOCK = 512
MAX_MEMBERS = 10000
MAX_EXPANDED_BYTES = 8 * 1024**3
MAX_DEPTH = 32
RESERVED = {"CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$"} | {
    prefix + digit for prefix in ("COM", "LPT") for digit in "123456789¹²³"
}


class InspectionLimit(ValueError):
    pass


def canonical_name(name, directory):
    # Support ordinary relative paths and the conventional tar -C root .
    # spelling, not archive-selected extraction destinations.
    if directory and name in (".", "./"):
        return ()
    if not name or name.startswith("/"):
        raise ValueError("Unsafe member path.")
    if name.startswith("./"):
        name = name[2:]
    if directory:
        name = name.removesuffix("/")
    if not name or len(name) > 500:
        raise ValueError("Unsupported member path.")
    parts = name.split("/")
    if len(parts) > MAX_DEPTH:
        raise ValueError("Unsupported member depth.")
    for part in parts:
        if (not part or part in (".", "..") or part.endswith((".", " "))
                or any(ord(c) < 32 or ord(c) == 127 or c in '\\:<>"|?*' for c in part)
                or part.split(".")[0].rstrip(" ").upper() in RESERVED
                or any(0xD800 <= ord(c) <= 0xDFFF for c in part)):
            raise ValueError("Unsafe member path.")
    return tuple(unicodedata.normalize("NFC", part).casefold() for part in parts)


class BoundedReader:
    def __init__(self, stream, limit):
        self.stream = stream
        self.limit = limit
        self.count = 0

    def read(self, size):
        size = min(size, self.limit - self.count + 1)
        data = self.stream.read(size)
        self.count += len(data)
        if self.count > self.limit:
            raise InspectionLimit("Expanded byte budget exceeded.")
        return data

    def exact(self, size):
        data = self.read(size)
        if len(data) != size:
            raise ValueError("Truncated tar stream.")
        return data


def inspect_tar(stream, *, max_members=MAX_MEMBERS, max_expanded=MAX_EXPANDED_BYTES,
                expected_inventory=None):
    if (type(max_members) is not int or not 1 <= max_members <= MAX_MEMBERS
            or type(max_expanded) is not int or not 1024 <= max_expanded <= MAX_EXPANDED_BYTES):
        raise ValueError("Invalid archive limits.")
    reader = BoundedReader(stream, max_expanded)
    explicit = set()
    directories = set()
    files = set()
    members = regular = dirs = empty = payload_bytes = 0
    matched = mismatched = unexpected = 0
    seen_inventory = set()
    groups = {key: {"files": 0, "bytes": 0} for key in ("originals", "derivatives", "other")}
    zero = bytes(BLOCK)
    while True:
        header = reader.exact(BLOCK)
        if header == zero:
            if reader.exact(BLOCK) != zero:
                raise ValueError("Invalid tar terminator.")
            # Drain gzip to EOF to validate CRC/trailer and reject nonzero
            # data after the tar terminator. Never interpret a second archive.
            while tail := reader.read(CHUNK):
                if any(tail):
                    raise ValueError("Unexpected trailing tar data.")
            break
        members += 1
        if members > max_members:
            raise InspectionLimit("Member budget exceeded.")
        # Deliberately strict subset: ordinary regular files and directories.
        # No PAX/GNU extended headers, sparse files, links or special entries.
        info = tarfile.TarInfo.frombuf(header, encoding="utf-8", errors="strict")
        if info.type not in (tarfile.REGTYPE, tarfile.AREGTYPE, tarfile.DIRTYPE):
            raise ValueError("Unsupported or unsafe tar member type.")
        directory = info.type == tarfile.DIRTYPE
        if type(info.size) is not int or info.size < 0 or (directory and info.size):
            raise ValueError("Invalid tar member size.")
        path = canonical_name(info.name, directory)
        if path in explicit or (not directory and path in directories):
            raise ValueError("Duplicate or conflicting member path.")
        for depth in range(1, len(path)):
            ancestor = path[:depth]
            if ancestor in files:
                raise ValueError("File used as a parent directory.")
            directories.add(ancestor)
        explicit.add(path)
        if directory:
            dirs += 1
            directories.add(path)
            continue
        files.add(path)
        regular += 1
        empty += info.size == 0
        payload_bytes += info.size
        group = ("originals" if path[:1] == ("resource-assets",) else
                 "derivatives" if path[:2] == ("private", "pptx-rendered") else "other")
        groups[group]["files"] += 1
        groups[group]["bytes"] += info.size
        remaining = info.size
        digest = hashlib.sha256() if expected_inventory is not None else None
        while remaining:
            count = min(CHUNK, remaining)
            block = reader.exact(count)
            if digest is not None:
                digest.update(block)
            remaining -= count
        if expected_inventory is not None:
            key = info.name.removeprefix("./")
            if key not in expected_inventory:
                unexpected += 1
            else:
                seen_inventory.add(key)
                if expected_inventory[key] == (info.size, digest.hexdigest()):
                    matched += 1
                else:
                    mismatched += 1
        padding = (-info.size) % BLOCK
        if padding and any(reader.exact(padding)):
            raise ValueError("Invalid tar member padding.")
    inventory = {"status": "NOT_REQUESTED"}
    if expected_inventory is not None:
        missing = len(expected_inventory) - len(seen_inventory)
        inventory = {
            "status": "PASS_CAPTURE_INVENTORY_ONLY" if not (missing or mismatched or unexpected)
                      else "FAIL_CAPTURE_INVENTORY",
            "expected_files": len(expected_inventory), "matched_files": matched,
            "missing_files": missing, "mismatched_files": mismatched, "unexpected_files": unexpected,
        }
    return {
        "inventory_comparison": inventory,
        "status": "PASS_MEDIA_STRUCTURE_ONLY" if regular else "INCONCLUSIVE_EMPTY_MEDIA",
        "members": members, "regular_files": regular, "directories": dirs,
        "zero_byte_files": empty, "payload_bytes": payload_bytes,
        "expanded_bytes": reader.count, "by_prefix": groups,
        "limits": {"members": max_members, "expanded_bytes": max_expanded},
        "restore_readiness": "UNVERIFIED",
    }


def inspect_media_artifact(root, expected, *, expected_inventory=None):
    """Check exact bytes on the same open handle before parsing; no writes."""
    filename, magic = ARTIFACTS["private_media"]
    try:
        with ordinary_file(root / filename, MAX_ARTIFACT_BYTES) as (stream, size):
            if size != expected["bytes"]:
                raise ValueError("Artifact size changed.")
            digest = hashlib.sha256()
            remaining = size
            while remaining:
                block = stream.read(min(CHUNK, remaining))
                if not block:
                    raise ValueError("Artifact truncated.")
                digest.update(block)
                remaining -= len(block)
            if stream.read(1) or digest.hexdigest() != expected["sha256"]:
                raise ValueError("Artifact digest changed.")
            stream.seek(0)
            if stream.read(len(magic)) != magic:
                raise ValueError("Artifact header changed.")
            stream.seek(0)
            with gzip.GzipFile(fileobj=stream, mode="rb") as expanded:
                report = inspect_tar(expanded, expected_inventory=expected_inventory)
        return report
    except InspectionLimit:
        return {"status": "INCONCLUSIVE_INSPECTION_LIMIT", "restore_readiness": "UNVERIFIED"}
    except (OSError, EOFError, ValueError, tarfile.TarError, UnicodeError, OverflowError, zlib.error):
        return {"status": "FAIL_OR_UNSUPPORTED_MEDIA_STRUCTURE", "restore_readiness": "UNVERIFIED"}
