"""Run every browser unittest and fail closed if CI silently stops discovering them.

Unlike 'python tests/browser_x.py' without unittest.main, this makes a
zero-test result a hard CI failure. Every module is imported and every class
is discovered before a test can pass the browser gate.
"""
import json
import os
import sys
import unittest
from http.cookiejar import CookieJar
from urllib.error import HTTPError, URLError
from urllib.request import HTTPCookieProcessor, Request, build_opener

MIN_BROWSER_TESTS = 29


def verify_browser_environment():
    """Fail fast on a missing Django proxy or unseeded isolated test database.

    Browser cases mutate persistent teaching/class data. They must use the
    dedicated CI fixtures in a disposable test database, never a live account.
    """
    origin = os.environ.get("KAKSHYA_BASE_URL", "http://127.0.0.1:5173").rstrip("/")
    password = os.environ.get("KAKSHYA_BROWSER_TEST_PASSWORD", "Correct-Horse-71!")
    opener = build_opener(HTTPCookieProcessor(CookieJar()))
    stage = "Vite homepage"
    url = origin + "/"

    try:
        print(f"Checking {stage}: {url}", flush=True)
        with opener.open(Request(url, headers={"Accept": "text/html"}), timeout=8) as response:
            if response.status != 200:
                raise RuntimeError(f"Vite returned HTTP {response.status} for /")

        stage = "Django CSRF via Vite proxy"
        url = origin + "/api/auth/csrf/"
        print(f"Checking {stage}: {url}", flush=True)
        with opener.open(Request(
            url,
            headers={"Accept": "application/json"},
        ), timeout=8) as response:
            payload = json.load(response)
            token = payload.get("csrfToken") if isinstance(payload, dict) else None
            if response.status != 200 or not token:
                raise RuntimeError("Django CSRF response did not include csrfToken")

        # One disposable CI fixture proves Django auth, cookies, and the
        # database seed. Do not replace it with the user's personal login.
        body = json.dumps({
            "identifier": "ci-teacher@example.test",
            "password": password,
        }).encode("utf-8")
        stage = "isolated CI teacher fixture login"
        url = origin + "/api/auth/login/"
        print(f"Checking {stage}: {url}", flush=True)
        with opener.open(Request(
            url,
            data=body,
            headers={
                "Accept": "application/json",
                "Content-Type": "application/json",
                "X-CSRFToken": token,
            },
            method="POST",
        ), timeout=8) as response:
            payload = json.load(response)
            if response.status != 200 or not isinstance(payload, dict) or not payload.get("id"):
                raise RuntimeError("CI teacher fixture login was not verified")

    except HTTPError as error:
        print(
            f"Browser prerequisites failed at {stage}: HTTP {error.code} from {error.url}.\n"
            "If CSRF failed, check Django and Vite's /api proxy. If the CI teacher "
            "login failed, inspect fixtures with: "
            "python tests/seed_browser_fixtures.py (read-only). "
            "Use an ISOLATED test database.",
            file=sys.stderr,
        )
        return False
    except (URLError, TimeoutError, OSError, ValueError, RuntimeError) as error:
        print(
            f"Browser prerequisites failed at {stage} ({url}): "
            f"{type(error).__name__}: {error}\n"
            "Check the matching server terminal and compare direct Django and "
            "Vite-proxied /api/auth/csrf/ responses. Use CI fixtures ONLY in "
            "a disposable test database.",
            file=sys.stderr,
        )
        return False

    print(
        "Browser prerequisites OK: Vite, Django CSRF, and isolated CI teacher "
        "fixture login responded.",
        flush=True,
    )
    return True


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

    if not verify_browser_environment():
        print(
            "Browser acceptance tests have NOT run. Do not point these tests at a "
            "personal or production database; follow .github/workflows/browser-ci.yml "
            "for isolated PostgreSQL fixtures.",
            file=sys.stderr,
        )
        return 2

    print(f"Running {count} real Chromium and Firefox unittest cases.", flush=True)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main())
