"""Run every browser unittest and fail closed if CI silently stops discovering them.

Unlike 'python tests/browser_x.py' without unittest.main, this makes a
zero-test result a hard CI failure. Every module is imported and every class
is discovered before a test can pass the browser gate.
"""
import sys
import unittest

MIN_BROWSER_TESTS = 29


def walk_cases(suite):
    for case in suite:
        if isinstance(case, unittest.TestSuite):
            yield from walk_cases(case)
        else:
            yield case


def main():
    suite = unittest.defaultTestLoader.discover("tests", pattern="browser_*.py")
    cases = list(walk_cases(suite))
    count = len(cases)

    # unittest counts one _FailedTest per failed module import. The old
    # minimum-count gate hid the original exception, making 17 failed imports
    # look like 17 valid tests. Show those failures before the threshold check.
    failed_imports = [case for case in cases if type(case).__name__ == "_FailedTest"]
    if failed_imports:
        print(
            f"Browser test discovery failed to import {len(failed_imports)} module(s). "
            "Their original exceptions follow:",
            file=sys.stderr,
            flush=True,
        )
        unittest.TextTestRunner(verbosity=2).run(unittest.TestSuite(failed_imports))
        print(
            "\nFor a local Windows installation, use the same Python interpreter "
            "for all browser-test dependencies:\n"
            "  python -m pip install -r backend/requirements.txt\n"
            "  python -m pip install playwright==1.56.0\n"
            "  python -m playwright install chromium firefox\n"
            "Then run: python tests/run_browser_suite.py\n"
            "The actual exception above is authoritative if a different import failed.",
            file=sys.stderr,
            flush=True,
        )
        return 2

    if count < MIN_BROWSER_TESTS:
        print(
            f"Browser suite discovered only {count} valid tests "
            f"(expected >={MIN_BROWSER_TESTS}).",
            file=sys.stderr,
        )
        return 2

    print(f"Running {count} real Chromium and Firefox unittest cases.", flush=True)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main())
