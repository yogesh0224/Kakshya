"""Run every browser unittest and fail closed if CI silently stops discovering them.

Unlike 'python tests/browser_x.py' without unittest.main, this makes a
zero-test result a hard CI failure. Every module is imported and every class
is discovered before a test can pass the browser gate.
"""
import sys
import unittest

suite = unittest.defaultTestLoader.discover("tests", pattern="browser_*.py")
count = suite.countTestCases()
if count < 27:
    print(f"Browser suite discovery returned only {count} tests (expected >=27).", file=sys.stderr)
    sys.exit(2)

print(f"Running {count} real Chromium and Firefox unittest cases.", flush=True)
result = unittest.TextTestRunner(verbosity=2).run(suite)
sys.exit(0 if result.wasSuccessful() else 1)
