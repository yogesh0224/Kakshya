"""Fixed in-process CI workload. No URL, credentials or traffic options."""
import os
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from math import ceil
from threading import Barrier
from time import monotonic, sleep
from unittest.mock import patch

import django
import psycopg


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def start():
    require(os.getenv("GITHUB_ACTIONS") == "true", "Disposable CI only")
    os.environ["DJANGO_SETTINGS_MODULE"] = "kakshya.settings"
    django.setup()
    from django.db import connection
    from django.test import override_settings

    config = connection.settings_dict
    require((connection.vendor, config["HOST"], config["PORT"], config["NAME"], config["USER"])
            == ("postgresql", "127.0.0.1", "5432", "capacity_ci", "capacity_ci"),
            "Expected local capacity database")
    with connection.cursor() as cursor:
        cursor.execute("SELECT rolsuper, rolconnlimit FROM pg_roles WHERE rolname = current_user")
        require(cursor.fetchone() == (False, 6), "Require a dedicated six-slot role")
    with override_settings(
        ROOT_URLCONF="kakshya.urls_production",
        KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
        KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
        KAKSHYA_CLASS_PIN_PEPPER="synthetic-capacity-fixture-only-0000",
        CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}},
        PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"],
    ):
        run()


def seed():
    from django.test import Client
    from rest_framework.test import APIClient
    from authenticate.models import User
    from classrooms.models import ClassMembership
    from operations.models import InstitutionMembership
    from classroom_access.models import RoomDevice
    from classroom_access.test_board_memory import BoardMemoryTests

    fixture = BoardMemoryTests()
    fixture.setUp()
    boards = []
    for index in range(2):
        if index:
            room = RoomDevice.objects.get()
            room.name = "Room A"
            room.save(update_fields=["name"])
            fixture.board = APIClient()
            fixture.teacher = fixture.outsider
            fixture.phone.force_login(fixture.teacher)
            fixture.shift = fixture.science_shift
            ClassMembership.objects.create(classroom=fixture.science, user=fixture.teacher, role="teacher")
        fixture.activate()
        snapshot = fixture.snapshot(fixture.ink())
        snapshot["stage"]["follow_enabled"] = True
        require(fixture.post(snapshot).status_code == 200, "Initial save failed")
        boards.append((fixture.board, fixture.url(), fixture.lesson_id, snapshot))

    classes = (fixture.management, fixture.science)
    users = User.objects.bulk_create([
        User(username=f"student-{i}", password="!") for i in range(1000)
    ])
    InstitutionMembership.objects.bulk_create([
        InstitutionMembership(institution=fixture.org, user=user, role="student") for user in users
    ])
    ClassMembership.objects.bulk_create([
        ClassMembership(classroom=classes[i % 2], user=user, role="student")
        for i, user in enumerate(users)
    ])
    students = []
    for i, user in enumerate(users):
        client = Client(raise_request_exception=False)
        client.force_login(user)
        url = f"/api/classes/{classes[i % 2].pk}/teaching-sessions/active/"
        students.append((client, url, boards[i % 2][2]))
    return students, boards, fixture.now


def request(kind, target, revision, due):
    started = monotonic()
    try:
        client, url, lesson, *extra = target
        if kind == "poll":
            response = client.get(url)
        else:
            snapshot = extra[0]
            snapshot["boards"][0]["strokes"][0]["id"] = f"ink-{revision}"
            response = client.post(url, {
                "snapshot": snapshot, "expected_revision": revision,
                "expected_session_id": lesson,
            }, format="json")
        status = str(response.status_code)
        if status == "200":
            data = response.json() or {}
            if kind == "poll":
                valid = data.get("id") == lesson and data.get("follow_enabled") is True
            else:
                valid = data.get("session_id") == lesson and data.get("revision") == revision + 1
            if not valid:
                status = "wrong-payload"
    except Exception as exc:
        status = type(exc).__name__
    return kind, status, started - due, monotonic() - due


def slots():
    from django.db import connection
    with connection.cursor() as cursor:
        cursor.execute("SELECT count(*) FROM pg_stat_activity WHERE usename = current_user")
        return cursor.fetchone()[0]


def report(line):
    print(line, flush=True)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8") as out:
        print(line, file=out)


def percentile(values, p):
    return round(sorted(values)[ceil(len(values) * p) - 1] * 1000, 1)


def phase(pool, label, students, boards, revision, burst=False):
    # One request per client per wave. Delay starts at the planned arrival,
    # so queued work cannot disappear from the reported latency.
    due = monotonic()
    futures = []
    peak = 0
    sample_at = due
    for i, student in enumerate(students):
        when = due if burst else due + 5 * i / len(students)
        if when > monotonic():
            sleep(max(0, when - monotonic()))
        if i == len(students) // 2:
            futures.extend(pool.submit(request, "save", b, revision, when) for b in boards)
        futures.append(pool.submit(request, "poll", student, revision, when))
        if monotonic() >= sample_at:
            peak = max(peak, slots())
            sample_at = monotonic() + 0.1
    while not all(f.done() for f in futures):
        peak = max(peak, slots())
        sleep(0.05)
    elapsed = monotonic() - due
    results = [f.result() for f in futures]
    for kind in ("poll", "save"):
        rows = [row for row in results if row[0] == kind]
        times = [row[3] for row in rows]
        errors = Counter(row[1] for row in rows if row[1] != "200")
        report(f"| {label} | {kind} | {len(rows)} | {dict(errors) or '-'} | "
               f"{percentile(times, .5)} | {percentile(times, .95)} | {percentile(times, .99)} | "
               f"{percentile([row[2] for row in rows], .95)} | "
               f"{percentile([row[3] - row[2] for row in rows], .95)} | {sum(t > 5 for t in times)} | "
               f"{elapsed:.2f} | {peak} |")
    require(all(row[1] == "200" for row in results), "Unexpected response in " + label)


def drain(barrier):
    from django.db import connections
    connections.close_all()
    barrier.wait(timeout=10)


def exhaustion(pool, student):
    from django.db import connection

    def connect():
        return psycopg.connect(host="127.0.0.1", dbname="capacity_ci", user="capacity_ci",
                               password=connection.settings_dict["PASSWORD"], connect_timeout=3)

    with ExitStack() as stack:
        # One monitoring connection plus five holders. Never fill server-wide slots.
        for _ in range(5):
            stack.enter_context(connect())
        require(slots() == 6, "Unexpected slot count")
        try:
            with connect():
                raise RuntimeError("Role limit not enforced")
        except psycopg.OperationalError as exc:
            require("too many connections for role" in str(exc), "Unexpected refusal")
        # Use a drained application thread so the ORM needs a new connection.
        result = pool.submit(request, "poll", student, 0, monotonic()).result(timeout=10)
        report(f"\nPoll with no free database slot returned {result[1]} in {result[3]*1000:.1f} ms.")
        require(result[1] == "503", "Unexpected response during connection refusal")
    with connect() as probe:
        require(probe.execute("SELECT 1").fetchone() == (1,), "Reconnect failed")
    report("\nSix role connections held. Seventh refused. Fresh query succeeded after release.\n")


def run():
    from teaching.models import TeachingSession
    students, boards, now = seed()
    with patch("django.utils.timezone.now", return_value=now), ThreadPoolExecutor(max_workers=4) as pool:
        report("| Wave | Route | Count | Errors | p50 ms | p95 ms | p99 ms | Queue p95 ms | Processing p95 ms | >5s | Wave s | Peak slots |")
        report("|---|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|")
        for revision, (label, count) in enumerate([
            ("100", 100), ("500", 500), ("1000", 1000), ("burst", 1000), ("recovery", 100),
        ], 1):
            phase(pool, label, students[:count], boards, revision, burst=label == "burst")
            if label == "burst":
                barrier = Barrier(4)
                list(pool.map(drain, [barrier] * 4))
                exhaustion(pool, students[0])
                report("| Wave | Route | Count | Errors | p50 ms | p95 ms | p99 ms | Queue p95 ms | Processing p95 ms | >5s | Wave s | Peak slots |")
                report("|---|---|---:|---|---:|---:|---:|---:|---:|---:|")
        for _, _, lesson, _ in boards:
            require(TeachingSession.objects.get(pk=lesson).revision == 6, "Lost save")


if __name__ == "__main__":
    start()
