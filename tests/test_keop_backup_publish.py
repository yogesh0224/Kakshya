"""Offline integration tests. CI separately exercises real PostgreSQL and GPG."""
from datetime import timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from scripts import keop_backup_seal as seal
from scripts.keop_backup_publish import publish
from test_keop_backup_seal import COMMIT, SIGNER, RECIPIENT, NOW, FakeGPG, fixture


class PublishTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = root = Path(temp.name)
        for name in ("stage", "archive", "ledger"):
            (root / name).mkdir()
        self.archive = root / "archive"
        self.args = dict(source=root / "source", staging=root / "stage",
                         destination=self.archive, ledger=root / "ledger" / "first",
                         commit=COMMIT, inventory_sha256=fixture(root / "source"),
                         writer=FakeGPG(root / "writer"), verifier=FakeGPG(root / "verifier"),
                         signer=SIGNER, recipient=RECIPIENT, initialize=True, now=NOW)

    def run_backup(self, **args):
        return publish(**{**self.args, **args})

    def next_backup(self, first, **changes):
        new = self.root / "new"
        stamp = NOW + timedelta(hours=1)
        args = dict(source=new, inventory_sha256=fixture(new, stamp), now=stamp,
                    ledger=self.root / "ledger" / "second", initialize=False,
                    previous=self.args["ledger"], previous_sha256=first["index_sha256"])
        return self.run_backup(**{**args, **changes})

    def test_recover_first_after_second(self):
        first = self.run_backup()
        self.assertEqual(self.next_backup(first)["verified_generations"], 2)
        self.assertFalse(list(self.args["staging"].iterdir()))
        copy = self.archive / first["generation"]
        self.assertEqual({p.name for p in copy.iterdir()}, seal.SEALED)
        restored = self.root / "restored"
        seal.unseal(copy, restored, COMMIT, FakeGPG(self.root / "recovery"), SIGNER, RECIPIENT, NOW)
        for name in seal.FILES:
            self.assertEqual((restored / name).read_bytes(), (self.root / "source" / name).read_bytes())

    def test_invalid_inventory_never_published(self):
        with self.assertRaises(ValueError):
            self.run_backup(inventory_sha256="0" * 64)
        self.assertFalse(list(self.archive.iterdir()))

    def test_refuse_overlapping_paths(self):
        with self.assertRaises(ValueError):
            self.run_backup(staging=self.archive)

    def test_refuse_reset_or_overwrite(self):
        self.run_backup()
        with self.assertRaises(FileExistsError):
            self.run_backup()
        with self.assertRaises(ValueError):
            self.run_backup(ledger=self.root / "ledger" / "reset")

    def test_wrong_prior_digest(self):
        with self.assertRaises(ValueError):
            self.next_backup(self.run_backup(), previous_sha256="1" * 64)
        self.assertEqual(len(list(self.archive.iterdir())), 1)

    def test_stale_copy(self):
        with self.assertRaises(ValueError):
            self.run_backup(now=NOW + timedelta(hours=27))
        self.assertFalse(list(self.archive.iterdir()))

    def test_missing_generation_blocks_append(self):
        first = self.run_backup()
        (self.archive / first["generation"]).rename(self.root / "detached")
        with self.assertRaises(ValueError):
            self.next_backup(first)
        self.assertFalse(list(self.archive.iterdir()))
