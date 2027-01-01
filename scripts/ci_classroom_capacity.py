"""Fixed local multi-process CI workload. No URL, credentials or traffic options."""
import json
import os
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, contextmanager
from math import ceil
from multiprocessing import get_context
from threading import Barrier
from time import monotonic, sleep
from unittest.mock import patch

import django
import psycopg


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def start(workload):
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
        require(cursor.fetchone() == (False, 8), "Require a dedicated eight-slot role")
    with override_settings(
        ROOT_URLCONF="kakshya.urls_production",
        KAKSHYA_CLASSROOM_ACCESS_ENABLED=True,
        KAKSHYA_CLASSROOM_LOBBY_ENABLED=True,
        KAKSHYA_CLASS_PIN_PEPPER="synthetic-capacity-fixture-only-0000",
        CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}},
        PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"],
    ):
        workload()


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
        if status == "503" and json.loads(response.content).get("code") == "poll_busy":
            require(response.get("Retry-After") == "5", "Missing retry interval")
            status = "busy"
        if status == "200":
            data = json.loads(response.content) or {}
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


def drain_threads(pool, count):
    barrier = Barrier(count)

    def close_thread(_):
        from django.db import connections
        connections.close_all()
        # Every thread must close its own connection before any can return.
        barrier.wait(timeout=10)

    list(pool.map(close_thread, range(count)))


def verify_cleanup(label):
    # Process termination and PostgreSQL backend exit are asynchronous.
    started = monotonic()
    initial = current = slots()
    while current > 1 and monotonic() - started < 2:
        sleep(0.05)
        current = slots()
    elapsed = round((monotonic() - started) * 1000)
    report(f"\n{label}: {initial} to {current} database connections in {elapsed} ms.")
    require(current == 1, f"{label}: {current} slots still occupied after {elapsed} ms")


def report(line):
    print(line, flush=True)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8") as out:
        print(line, file=out)


def percentile(values, p):
    return round(sorted(values)[ceil(len(values) * p) - 1] * 1000, 1)


def worker(pipe, index, workers, threads, limit, students, boards, now):
    from django.test import override_settings
    from django.test.client import ClientHandler

    with override_settings(KAKSHYA_ACTIVE_POLL_SLOTS=limit), patch(
        "django.utils.timezone.now", new=lambda: now
    ), ThreadPoolExecutor(max_workers=threads) as pool:
        # Django's test client normally creates middleware per student.
        # One chain per process makes the admission semaphore shared.
        handler = ClientHandler()
        handler.load_middleware()
        for client, *_ in students:
            client.handler = handler
        pipe.send("ready")
        while True:
            message = pipe.recv()
            if message is None:
                drain_threads(pool, threads)
                return
            count, revision, burst, due = message
            jobs = [(i, "poll", students[i]) for i in range(index, count, workers)]
            jobs.extend((count // 2, "save", board) for i, board in enumerate(boards)
                        if i % workers == index)
            pending = []
            for i, kind, target in sorted(jobs, key=lambda job: job[0]):
                when = due if burst else due + 5 * i / count
                if when > monotonic():
                    sleep(max(0, when - monotonic()))
                pending.append(pool.submit(request, kind, target, revision, when))
            pipe.send([future.result() for future in pending])


def phase(pipes, label, count, revision, limit, reserved):
    due = monotonic() + 0.1
    for pipe in pipes:
        pipe.send((count, revision, label == "burst", due))
    results = []
    waiting = set(pipes)
    peak = 0
    while waiting:
        require(monotonic() - due < 60, "Worker failed to drain")
        peak = max(peak, slots() - reserved)
        for pipe in list(waiting):
            if pipe.poll():
                results.extend(pipe.recv())
                waiting.remove(pipe)
        if waiting:
            sleep(0.05)
    elapsed = monotonic() - due
    for kind, expected in (("poll", count), ("save", 2)):
        rows = [row for row in results if row[0] == kind]
        require(len(rows) == expected, "Lost request")
        ok = [r for r in rows if r[1] == "200"]
        errors = Counter(r[1] for r in rows if r[1] != "200")
        require(ok, f"No successful {kind} responses: {errors}")
        times = [r[3] for r in ok]
        report(f"| {label} | {kind} | {len(ok)} | {dict(errors) or '-'} | "
               f"{percentile(times, .5)} | {percentile(times, .95)} | {percentile(times, .99)} | "
               f"{percentile([r[2] for r in ok], .95)} | "
               f"{percentile([r[3] - r[2] for r in ok], .95)} | {sum(t > 5 for t in times)} | "
               f"{elapsed:.2f} | {peak} |")
        require(not errors or (kind == "poll" and limit and set(errors) == {"busy"}),
                f"Unexpected {kind} response: {errors}")


def connect():
    from django.db import connection
    return psycopg.connect(host="127.0.0.1", dbname="capacity_ci", user="capacity_ci",
                           password=connection.settings_dict["PASSWORD"], connect_timeout=3)


@contextmanager
def worker_group(target, workers, *args):
    from django.db import connections
    # No live database sockets or request threads at fork time.
    connections.close_all()
    ctx = get_context("fork")
    processes, pipes = [], []
    try:
        for index in range(workers):
            parent, child = ctx.Pipe()
            process = ctx.Process(target=target, args=(
                child, index, workers, *args,
            ))
            process.start()
            child.close()
            processes.append(process)
            pipes.append(parent)
        for pipe in pipes:
            require(pipe.poll(20) and pipe.recv() == "ready", "Worker startup failed")
        yield processes, pipes
        for pipe in pipes:
            pipe.send(None)
        for process in processes:
            process.join(10)
            require(process.exitcode == 0, "Worker exit failed")
        verify_cleanup("After worker exit")
    finally:
        for process in processes:
            if process.is_alive():
                process.terminate()
            process.join(5)
        for pipe in pipes:
            pipe.close()


def profile(config, students, boards, now, revision, waves):
    workers, threads, limit, budget = config
    report(f"\n### {workers}x{threads} | poll cap {limit} | slots {budget}\n")
    report("| Wave | Route | OK | Errors | p50 ms | p95 ms | p99 ms | Queue p95 ms | Processing p95 ms | >5s | Wave s | Peak slots |")
    report("|---|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|")
    with worker_group(worker, workers, threads, limit, students, boards, now) as (_, pipes):
        with ExitStack() as stack:
            reserved = 8 - budget
            for _ in range(reserved):
                stack.enter_context(connect())
            for label, count in waves:
                phase(pipes, label, count, revision, limit, reserved)
                revision += 1
    return revision


def exhaustion(pool, student):
    with ExitStack() as stack:
        # One monitoring connection plus seven holders. Never fill server-wide slots.
        for _ in range(7):
            stack.enter_context(connect())
        require(slots() == 8, "Unexpected slot count")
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
    report("\nEight role connections held. Ninth refused. Fresh query succeeded after release.\n")


def run():
    from teaching.models import TeachingSession
    students, boards, now = seed()
    revision = 1
    # Fixed workload and two passes in opposite order to expose runner noise.
    configs = [(1, 4, 0, 6), (2, 2, 0, 6), (2, 2, 1, 6), (3, 2, 0, 8)]
    waves = [("100", 100), ("500", 500), ("1000", 1000), ("burst", 1000)]
    for sequence in (configs, list(reversed(configs))):
        for config in sequence:
            revision = profile(config, students, boards, now, revision, waves)
    with ThreadPoolExecutor(max_workers=1) as pool:
        exhaustion(pool, students[0])
    revision = profile(configs[1], students, boards, now, revision, [("recovery", 100)])
    for _, _, lesson, _ in boards:
        require(TeachingSession.objects.get(pk=lesson).revision == revision, "Lost save")


if __name__ == "__main__":
    start(run)
