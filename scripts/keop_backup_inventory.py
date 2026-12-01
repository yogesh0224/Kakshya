"""Read an independently trusted capture-time media inventory, never export keys."""
import hashlib
import json

from scripts.keop_backup_verify import SHA, ordinary_file
from scripts.keop_backup_media_inspect import canonical_name, MAX_MEMBERS, MAX_EXPANDED_BYTES
from scripts.keop_cost_model import unique_object

MAX_INVENTORY_BYTES = 8 * 1024**2


def read_inventory(root, expected_digest, manifest):
    if not isinstance(expected_digest, str) or not SHA.fullmatch(expected_digest):
        raise ValueError("Require independently recorded inventory SHA-256.")
    with ordinary_file(root / "media-inventory.json", MAX_INVENTORY_BYTES) as (stream, size):
        raw = stream.read(MAX_INVENTORY_BYTES + 1)
        if len(raw) != size or hashlib.sha256(raw).hexdigest() != expected_digest:
            raise ValueError("Inventory identity mismatch.")
    data = json.loads(raw.decode("utf-8-sig"), object_pairs_hook=unique_object)
    if not isinstance(data, dict) or set(data) != {
        "format_version", "backup_commit", "database_sha256", "private_media_sha256", "files",
    }:
        raise ValueError("Invalid inventory fields.")
    if (type(data["format_version"]) is not int or data["format_version"] != 1
            or data["backup_commit"] != manifest["backup_commit"]
            or data["database_sha256"] != manifest["artifacts"]["database"]["sha256"]
            or data["private_media_sha256"] != manifest["artifacts"]["private_media"]["sha256"]):
        raise ValueError("Inventory generation mismatch.")
    rows = data["files"]
    if not isinstance(rows, list) or not 1 <= len(rows) <= MAX_MEMBERS:
        raise ValueError("Require bounded nonempty inventory.")
    expected = {}
    aliases = set()
    total = 0
    for row in rows:
        if not isinstance(row, dict) or set(row) != {"key", "bytes", "sha256"}:
            raise ValueError("Invalid inventory row.")
        key, length, digest = row["key"], row["bytes"], row["sha256"]
        if (not isinstance(key, str) or key.startswith("./")
                or type(length) is not int or not 0 <= length <= MAX_EXPANDED_BYTES
                or not isinstance(digest, str) or not SHA.fullmatch(digest)):
            raise ValueError("Invalid inventory file identity.")
        alias = canonical_name(key, False)
        if alias in aliases:
            raise ValueError("Duplicate inventory path.")
        aliases.add(alias)
        expected[key] = (length, digest)
        total += length
        if total > MAX_EXPANDED_BYTES:
            raise ValueError("Inventory byte limit exceeded.")
    return expected
