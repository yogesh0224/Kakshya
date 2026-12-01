"""In-memory synthetic archives only, no backup, database or extraction."""
import gzip
import hashlib
import io
import tarfile
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from scripts.keop_backup_media_inspect import (
    InspectionLimit, canonical_name, inspect_media_artifact, inspect_tar,
)


def archive(entries):
    stream = io.BytesIO()
    with tarfile.open(fileobj=stream, mode="w", format=tarfile.USTAR_FORMAT) as tar:
        for name, kind, data in entries:
            item = tarfile.TarInfo(name)
            item.type = kind
            item.size = len(data)
            tar.addfile(item, io.BytesIO(data))
    return stream.getvalue()


def file(name, data=b"abc"):
    return name, tarfile.REGTYPE, data


class MediaInspectTests(unittest.TestCase):
    def test_regular_members_and_prefix_totals_no_names(self):
        data = archive([(".", tarfile.DIRTYPE, b""), file("./resource-assets/private.pdf"),
                        file("private/pptx-rendered/secret.pdf", b""),
                        file("other.pdf", b"ab")])
        out = inspect_tar(io.BytesIO(data))
        self.assertEqual(out["status"], "PASS_MEDIA_STRUCTURE_ONLY")
        self.assertEqual(out["regular_files"], 3)
        self.assertEqual(out["zero_byte_files"], 1)
        self.assertEqual(out["payload_bytes"], 5)
        self.assertEqual(out["by_prefix"]["originals"]["bytes"], 3)
        self.assertNotIn("secret.pdf", str(out))
        self.assertEqual(out["restore_readiness"], "UNVERIFIED")

    def test_unsafe_path_and_aliases(self):
        for name in ("../file", "/file", "C:/file", "a\\b", "x/../file",
                     "a//b", "a/NUL.txt", "a/file. ", "a/file:stream"):
            with self.subTest(name=name), self.assertRaises(ValueError):
                canonical_name(name, False)
        for names in (("A.pdf", "a.pdf"), ("a", "a/b"), ("a/b", "a"),
                      ("caf\u00e9", "cafe\u0301")):
            with self.assertRaises((ValueError, UnicodeError)):
                # USTAR supports UTF-8 names via tarfile's default encoding.
                inspect_tar(io.BytesIO(archive([file(name) for name in names])))

    def test_root_directory_is_only_explicit_relative_dot(self):
        for name in (".", "./"):
            self.assertEqual(canonical_name(name, True), ())
        for name in ("", "/", "//", ".//", "././"):
            with self.assertRaises(ValueError):
                canonical_name(name, True)

    def test_links_and_special_members_refused(self):
        for kind in (tarfile.SYMTYPE, tarfile.LNKTYPE, tarfile.FIFOTYPE,
                     tarfile.XHDTYPE, tarfile.GNUTYPE_LONGNAME):
            with self.assertRaises(ValueError):
                inspect_tar(io.BytesIO(archive([("a", kind, b"")])))

    def test_truncation_terminator_and_nonzero_trailing_data(self):
        data = archive([file("a")])
        for invalid in (data[:513], data[:1024], data[:1536],
                        data[:2048] + b"bad", data[:512] + b"abc" + b"x" * 509 + data[1024:]):
            with self.assertRaises(ValueError):
                inspect_tar(io.BytesIO(invalid))

    def test_limits_and_empty_archive(self):
        data = archive([file("a"), file("b")])
        with self.assertRaises(InspectionLimit):
            inspect_tar(io.BytesIO(data), max_members=1)
        with self.assertRaises(InspectionLimit):
            inspect_tar(io.BytesIO(data), max_expanded=1024)
        self.assertEqual(inspect_tar(io.BytesIO(archive([])))["status"], "INCONCLUSIVE_EMPTY_MEDIA")

    def test_matching_gzip_crc_and_corrupt_matching_bytes(self):
        raw = gzip.compress(archive([file("a")]))
        with TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / "private-media.tar.gz"
            for data, status in (
                (raw, "PASS_MEDIA_STRUCTURE_ONLY"),
                (raw[:-8] + bytes(8), "FAIL_OR_UNSUPPORTED_MEDIA_STRUCTURE"),
                (raw[:-3], "FAIL_OR_UNSUPPORTED_MEDIA_STRUCTURE"),
            ):
                path.write_bytes(data)
                expected = {"bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
                self.assertEqual(inspect_media_artifact(root, expected)["status"], status)
            self.assertEqual(inspect_media_artifact(root, {
                "bytes": len(data), "sha256": "0" * 64,
            })["status"], "FAIL_OR_UNSUPPORTED_MEDIA_STRUCTURE")
