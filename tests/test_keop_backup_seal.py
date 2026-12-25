"""Local synthetic fixtures; no production data or credentials."""
from datetime import datetime, timedelta, timezone
import gzip
import hashlib
import io
import json
from pathlib import Path
import tarfile
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from scripts import keop_backup_seal as seal

COMMIT = "a" * 40
SIGNER = "A" * 40
RECIPIENT = "B" * 40
NOW = datetime(2026, 12, 25, 12, tzinfo=timezone.utc)


def identity(data):
    return {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}


def fixture(root, stamp=NOW, mode="quiesced"):
    root.mkdir()
    database = b"PGDMP synthetic bytes; NOT a usable PostgreSQL dump"
    content = b"synthetic private teaching file"
    tar_buffer = io.BytesIO()
    with tarfile.open(fileobj=tar_buffer, mode="w", format=tarfile.USTAR_FORMAT) as tar:
        entry = tarfile.TarInfo("resource-assets/private-fixture.pdf")
        entry.size = len(content)
        tar.addfile(entry, io.BytesIO(content))
    media = gzip.compress(tar_buffer.getvalue())
    (root / "database.dump").write_bytes(database)
    (root / "private-media.tar.gz").write_bytes(media)
    manifest = {"format_version": 1, "backup_commit": COMMIT, "captured_at_utc": stamp.isoformat(),
                "capture_consistency": mode, "artifacts": {
                    "database": identity(database), "private_media": identity(media)}}
    (root / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    inventory = {"format_version": 1, "backup_commit": COMMIT,
                 "database_sha256": identity(database)["sha256"],
                 "private_media_sha256": identity(media)["sha256"],
                 "files": [{"key": entry.name, **identity(content)}]}
    raw = json.dumps(inventory).encode()
    (root / "media-inventory.json").write_bytes(raw)
    return identity(raw)["sha256"]


class FakeGPG:
    """Test double only; NOT encryption or a real signature."""
    def __init__(self, home):
        self.home = home
        home.mkdir()

    def encrypt(self, stream, target, recipient):
        target.write(recipient.encode() + stream.read())

    def sign(self, raw, target, signer):
        target.write(signer.encode() + hashlib.sha256(raw).digest())

    def verify(self, raw, path, signer):
        if path.read_bytes() != signer.encode() + hashlib.sha256(raw).digest():
            raise ValueError("fixture signature mismatch")

    def decrypt(self, stream, target, limit):
        stream.read(40)
        raw = stream.read()
        if len(raw) > limit:
            raise ValueError("fixture limit")
        target.write(raw)


class SealingTests(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.gpg = FakeGPG(self.root / "keys")
        self.source, self.sealed = self.root / "source", self.root / "sealed"
        self.inventory = fixture(self.source)

    def make(self):
        return seal.seal(self.source, self.sealed, COMMIT, self.inventory,
                         self.gpg, SIGNER, RECIPIENT, NOW)

    def monitor(self, **kwargs):
        return seal.monitor(self.sealed, COMMIT, self.gpg, SIGNER, RECIPIENT,
                            now=kwargs.pop("now", NOW), **kwargs)

    def test_round_trip_and_no_overwrite(self):
        self.assertEqual(self.make()["status"], "PASS_SEALED_BACKUP_ONLY")
        self.assertEqual(self.monitor()["status"], "PASS_SIGNED_CIPHERTEXT_FRESHNESS_ONLY")
        target = self.root / "opened"
        self.assertEqual(seal.unseal(self.sealed, target, COMMIT, self.gpg, SIGNER,
                                    RECIPIENT, NOW)["restore_readiness"], "UNVERIFIED")
        for name in seal.FILES:
            self.assertEqual((target / name).read_bytes(), (self.source / name).read_bytes())
        with self.assertRaises(FileExistsError):
            seal.unseal(self.sealed, target, COMMIT, self.gpg, SIGNER, RECIPIENT, NOW)
        with self.assertRaises(FileExistsError):
            self.make()

    def test_freshness_rollback_future(self):
        self.make()
        with self.assertRaises(ValueError):
            self.monitor(now=NOW + timedelta(hours=27))
        with self.assertRaises(ValueError):
            self.monitor(now=NOW + timedelta(hours=2),
                         min_captured_at=(NOW + timedelta(hours=1)).isoformat())
        with self.assertRaises(ValueError):
            self.monitor(now=NOW - timedelta(seconds=1))

    def test_ciphertext_tampering_missing_and_extra(self):
        self.make()
        path = self.sealed / "database.dump.gpg"
        original = path.read_bytes()
        path.write_bytes(original[:-1] + b"x")
        with self.assertRaises(ValueError):
            self.monitor()
        path.unlink()
        with self.assertRaises(ValueError):
            self.monitor()
        path.write_bytes(original)
        (self.sealed / "unexpected").touch()
        with self.assertRaises(ValueError):
            self.monitor()

    def test_forged_receipt_and_wrong_key(self):
        self.make()
        path = self.sealed / seal.RECEIPT
        raw = path.read_bytes()
        with self.assertRaises(ValueError):
            seal.monitor(self.sealed, COMMIT, self.gpg, RECIPIENT, SIGNER, now=NOW)
        path.write_bytes(raw.replace(COMMIT.encode(), b"c" * 40))
        with self.assertRaises(ValueError):
            self.monitor()

    def test_invalid_inventory_and_interrupted_encryption(self):
        with self.assertRaises(ValueError):
            seal.seal(self.source, self.sealed, COMMIT, "0" * 64,
                      self.gpg, SIGNER, RECIPIENT, NOW)
        self.assertFalse(self.sealed.exists())
        with patch.object(self.gpg, "encrypt", side_effect=ValueError("interrupted")):
            with self.assertRaises(ValueError):
                self.make()
        with self.assertRaises(ValueError):
            self.monitor()

    def test_overlap_and_shared_keys_refused(self):
        with self.assertRaises(ValueError):
            seal.seal(self.source, self.source / "sealed", COMMIT, self.inventory,
                      self.gpg, SIGNER, RECIPIENT, NOW)
        with self.assertRaises(ValueError):
            seal.seal(self.source, self.sealed, COMMIT, self.inventory,
                      self.gpg, SIGNER, SIGNER, NOW)

    def test_receipt_duplicate_fields_and_wrong_commit(self):
        self.make()
        raw = (self.sealed / seal.RECEIPT).read_bytes()
        with self.assertRaises(ValueError):
            seal.parse_receipt(raw, "b" * 40, RECIPIENT, NOW)
        with self.assertRaises(ValueError):
            seal.parse_receipt(b'{"format_version":1,' + raw[1:], COMMIT, RECIPIENT, NOW)

    def test_unverified_capture_refused(self):
        source = self.root / "unverified"
        digest = fixture(source, mode="unverified")
        with self.assertRaises(ValueError):
            seal.seal(source, self.sealed, COMMIT, digest, self.gpg, SIGNER, RECIPIENT, NOW)
        self.assertFalse(self.sealed.exists())


if __name__ == "__main__":
    unittest.main()
