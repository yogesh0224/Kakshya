"""CI-only accounting test using synthetic tokens. No HTTP, accounts or passwords."""
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import sys
from types import SimpleNamespace
import uuid

if (os.getenv("GITHUB_ACTIONS") != "true" or
        os.getenv("KAKSHYA_REDIS_URL") != "redis://127.0.0.1:6379/14"):
    raise SystemExit("Requires the disposable CI cache")
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
os.environ["DJANGO_SETTINGS_MODULE"] = "kakshya.settings"
import django
django.setup()

from authenticate.school_login import reserve, finish_success, Throttled


def check(condition):
    if not condition:
        raise AssertionError("Unexpected accounting result")


def acquire(address):
    try:
        return reserve(address, 60)
    except Throttled as exc:
        check(1 <= exc.wait <= 60)
        return None


school = uuid.uuid4().hex
with ThreadPoolExecutor(max_workers=8) as pool:
    first = list(pool.map(acquire, [school] * 65))
accepted = [r for r in first if r]
check(len(accepted) == 60)
check(acquire(uuid.uuid4().hex) is not None)
client, key, _ = accepted[0]
check(school not in key and 0 < client.ttl(key) <= 61)
for ticket in accepted:
    finish_success(SimpleNamespace(school_reservation=ticket))
for _ in range(60):
    ticket = acquire(school)
    check(ticket is not None)
    finish_success(SimpleNamespace(school_reservation=ticket))
check(acquire(school) is None)
print("PASS 60 pending cap, separate networks, successful releases and 120 total cap")
