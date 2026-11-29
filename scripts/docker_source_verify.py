"""Run the existing KEOP source/standalone Python checks inside an archive.

No Git metadata is needed, no Django is imported, and no database is accessed.
Run from the repository root with Python 3.12 and Node 20.
"""
from pathlib import Path
import sys
import unittest

from scripts.keop_acceptance import TEST_PATTERNS, experiments_retired
from scripts.no_db_verify import main as verify_source

ROOT = Path(__file__).resolve().parents[1]


def main():
    if verify_source():
        return 1
    if not experiments_retired(ROOT):
        print("FAIL: retired experimental runtime detected.", file=sys.stderr)
        return 1
    total = 0
    for pattern in TEST_PATTERNS:
        suite = unittest.defaultTestLoader.discover(
            str(ROOT / "tests"), pattern=pattern
        )
        if not suite.countTestCases():
            print(f"FAIL: no tests discovered for {pattern}", file=sys.stderr)
            return 1
        result = unittest.TextTestRunner(verbosity=2).run(suite)
        total += result.testsRun
        if not result.wasSuccessful() or result.skipped:
            print(f"FAIL: unsuccessful or skipped tests for {pattern}", file=sys.stderr)
            return 1
    print(f"PASS: {total} standalone Python tests; no skips; experimental runtime retired.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
