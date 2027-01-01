"""Bounded Linux CI soak on a disposable PostgreSQL service only."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from datetime import timedelta
from pathlib import Path
from threading import Barrier
from time import monotonic, sleep
from unittest.mock import patch

from ci_classroom_capacity import (
    connect, percentile, report, request, require, seed, slots, start, worker_group,
)

MINUTES = 10
WAVES = 12
STUDENTS = 500


def rotate_lesson(fixture):
    lesson = fixture.start_session()
    root = f"/api/teaching-sessions/{lesson}/"
    moment = fixture.client.post(root + "moments/", {
        "kind": "resource", "resource_id": str(fixture.resource.id), "resource_position": 1,
    }, format="json")
    require(moment.status_code == 201, "Lesson moment failed")
    end = fixture.client.post(root + "end/", {"title": "Stability exercise"}, format="json")
    require(end.status_code == 201, "Lesson finish failed")
    return lesson


def drain(barrier):
    from django.db import connections
    connections.close_all()
    barrier.wait(timeout=10)


def serve(pipe, index, workers, students, boards, lesson, now):
    from django.test.client import ClientHandler
    handler = ClientHandler()
    handler.load_middleware()
    for client, *_ in students:
        client.handler = handler
    origin = monotonic()

    def clock():
        return now + timedelta(seconds=monotonic() - origin)

    with patch("django.utils.timezone.now", new=clock), ThreadPoolExecutor(max_workers=2) as pool:
        pipe.send("ready")
        while True:
            command = pipe.recv()
            if command is None:
                return
            if command == "drain":
                barrier = Barrier(2)
                list(pool.map(drain, [barrier, barrier]))
                pipe.send("drained")
                continue
            if command == "outage":
                result = pool.submit(request, "poll", students[0], 0, monotonic()).result()
                pipe.send(result[1])
                continue

            due, count, revision = command
            pending = []
            cycle = None
            for i in range(index, count, workers):
                when = due + 5 * i / count
                sleep(max(0, when - monotonic()))
                if i == count // 2 + index:
                    pending.append(pool.submit(request, "save", boards[index], revision, when))
                if index == 0 and i == 0 and revision % WAVES == 0:
                    cycle = pool.submit(rotate_lesson, lesson)
                pending.append(pool.submit(request, "poll", students[i], revision, when))
            pipe.send(([job.result() for job in pending], cycle.result() if cycle else None))


def sample(processes):
    from django.db import connection
    # Proportional set size apportions shared pages across the forked workers.
    memory = []
    for process in processes:
        lines = Path(f"/proc/{process.pid}/smaps_rollup").read_text().splitlines()
        memory.append(next(int(line.split()[1]) for line in lines if line.startswith("Pss:")) / 1024)
    with connection.cursor() as cursor:
        cursor.execute("""
            SELECT count(*), count(*) FILTER (
                WHERE state LIKE 'idle in transaction%%' AND xact_start < now() - interval '10 seconds'
            ) FROM pg_stat_activity WHERE usename = current_user
        """)
        used, stuck = cursor.fetchone()
    require(used <= 5 and not stuck, f"Unexpected database use: {used} connections, {stuck} stuck")
    return memory, used


def wave(processes, pipes, due, count, revision):
    for pipe in pipes:
        pipe.send((due, count, revision))
    pending = set(pipes)
    rows, lessons, usage = [], [], []
    while pending:
        require(monotonic() < due + 30, "Wave exceeded its safety budget")
        usage.append(sample(processes))
        for pipe in list(pending):
            if pipe.poll():
                batch, lesson_id = pipe.recv()
                rows.extend(batch)
                if lesson_id:
                    lessons.append(lesson_id)
                pending.remove(pipe)
        if pending:
            sleep(0.25)
    polls = [r[3] for r in rows if r[0] == "poll"]
    saves = [r[3] for r in rows if r[0] == "save"]
    require(len(polls) == count and len(saves) == 2, "Missing poll or save")
    require(all(r[1] == "200" for r in rows), "Unexpected response or stale revision")
    return polls, saves, lessons, usage


def interrupt_and_recover(processes, pipes, revision):
    for pipe in pipes:
        pipe.send("drain")
    for pipe in pipes:
        require(pipe.poll(15) and pipe.recv() == "drained", "Database drain failed")
    require(slots() == 1, "Worker connections left open")
    with ExitStack() as stack:
        for _ in range(7):
            stack.enter_context(connect())
        require(slots() == 8, "Unexpected connection count")
        pipes[0].send("outage")
        require(pipes[0].poll(10) and pipes[0].recv() == "503", "Expected 503")
    polls, saves, _, _ = wave(processes, pipes, monotonic(), 100, revision)
    report(f"\nOutage 503. Same workers recovered: {len(polls)} polls "
           f"(p95 {percentile(polls, .95)} ms), {len(saves)} saves.")


def run():
    from rest_framework.test import APIClient
    from teaching.models import ClassMemory, TeachingSession
    from teaching.tests import TeachingSessionApiTests

    students, boards, now = seed()
    lesson = TeachingSessionApiTests()
    lesson.client = APIClient()
    lesson.setUp()
    completed = set()
    revision = 1
    with worker_group(serve, 2, students[:STUDENTS], boards, lesson, now) as (processes, pipes):
        report("| Minute | Polls | Poll p95 ms | >5s | Saves | Save p95 ms | Worker A MiB | Worker B MiB | Peak total MiB | Peak DB slots |")
        report("|---|---|---|---|---|---|---|---|---|---|")
        started = monotonic()
        for minute in range(1, MINUTES + 1):
            polls, saves, samples = [], [], []
            for _ in range(WAVES):
                due = started + (revision - 1) * 5
                reads, writes, finished, usage = wave(processes, pipes, due, STUDENTS, revision)
                polls.extend(reads)
                saves.extend(writes)
                completed.update(finished)
                samples.extend(usage)
                revision += 1
            require(len(completed) == minute, "Missing lesson rotation")
            a, b = samples[-1][0]
            peak = max(sum(memory) for memory, _ in samples)
            db_peak = max(used for _, used in samples)
            report(f"| {minute} | {len(polls)} | {percentile(polls, .95)} | "
                   f"{sum(t > 5 for t in polls)} | {len(saves)} | {percentile(saves, .95)} | "
                   f"{a:.1f} | {b:.1f} | {peak:.1f} | {db_peak} |")
        report(f"\nSustained workload: {monotonic() - started:.1f} s. Completed lessons: {len(completed)}.")
        interrupt_and_recover(processes, pipes, revision)
    require(slots() == 1, "Connections survived worker exit")
    require(ClassMemory.objects.filter(session_id__in=completed).count() == MINUTES, "Missing memory")
    for _, _, lesson_id, _ in boards:
        require(TeachingSession.objects.get(pk=lesson_id).revision == revision + 1, "Lost board save")
    report("All lesson memories and board revisions verified. Only the controller connection remains.")


if __name__ == "__main__":
    start(run)
