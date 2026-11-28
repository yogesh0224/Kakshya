import unittest

from scripts.keop_inventory import parse_tree, summarize


class InventoryTests(unittest.TestCase):
    def test_nul_records_and_spaces(self):
        raw = (b"100644 blob abc       12\tsrc/a b.jsx\0"
               b"100755 blob abc        3\tscripts/run.py\0"
               b"160000 commit abc      -\tvendor\0")
        self.assertEqual(list(parse_tree(raw)), [
            {"path": "src/a b.jsx", "bytes": 12, "mode": "100644"},
            {"path": "scripts/run.py", "bytes": 3, "mode": "100755"},
        ])

    def test_totals_and_source_exclusions(self):
        def row(path, size, mode="100644"):
            return {"path": path, "bytes": size, "mode": mode}

        result = summarize([
            row("README.md", 100), row("src/z.jsx", 10),
            row("src/a.jsx", 10), row("backend/test_x.py", 999),
            row("backend/app/migrations/0001.py", 999),
            row("src/link.js", 1000, "120000"),
        ], top=2)
        self.assertEqual(result["tracked_files"], 6)
        self.assertEqual(result["tracked_blob_bytes"], 3118)
        self.assertEqual(result["groups"]["src"], {"files": 3, "bytes": 1020})
        self.assertEqual([x["path"] for x in result["largest_source_files"]],
                         ["src/a.jsx", "src/z.jsx"])

    def test_empty_and_zero_limit(self):
        self.assertEqual(summarize([])["tracked_files"], 0)
        self.assertEqual(summarize([], top=0)["largest_source_files"], [])
        with self.assertRaises(ValueError):
            summarize([], top=-1)


if __name__ == "__main__":
    unittest.main()
