"""Run every browser unittest and fail closed if CI silently stops discovering them.

Unlike 'python tests/browser_x.py' without unittest.main, this makes a
zero-test result a hard CI failure. Every module is imported and every class
is discovered before a test can pass the browser gate.
"""
import sys
import unittest

suite = unittest.defaultTestLoader.discover("tests", pattern="browser_*.py")
count = suite.countTestCases()
if count < 29:
    print(f"Browser suite discovery returned only {count} tests (expected >=29).", file=sys.stderr)
    sys.exit(2)

# Log the discovered test IDs before browser execution so a failure can be
# traced back to its module and exact acceptance case in GitHub Actions.
def iter_cases(suite_or_case):
    if isinstance(suite_or_case, unittest.TestSuite):
        for child in suite_or_case:
            yield from iter_cases(child)
    else:
        yield suite_or_case


print(f"Running {count} real Chromium and Firefox unittest cases.", flush=True)
print("Discovered browser cases:", flush=True)
for case in iter_cases(suite):
    print("  " + case.id(), flush=True)
result = unittest.TextTestRunner(verbosity=2).run(suite)
sys.exit(0 if result.wasSuccessful() else 1)
