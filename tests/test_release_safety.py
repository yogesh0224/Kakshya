from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace as NS
import unittest

from scripts.release_safety import REQUIRED, additive_plan, history, evaluate


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.runs = [dict(path=p, head_sha="new", head_branch="main", event="push",
                          status="completed", conclusion="success", id=i, run_attempt=1)
                     for i, p in enumerate(REQUIRED)]

    def jobs(self, r):
        return [dict(name=REQUIRED[r["path"]], conclusion="success", head_sha="new")]

    def test_matching(self):
        self.assertEqual(evaluate(self.runs, "new", self.jobs), [])

    def test_missing_or_pending(self):
        for key, value in [("head_sha", "old"), ("event", "pull_request"),
                           ("head_branch", "dev"), ("status", "queued")]:
            self.assertEqual(evaluate([dict(self.runs[0], **{key:value})]+self.runs[1:],
                                      "new", self.jobs), ["build"])

    def test_failed_rerun_wins(self):
        for status in ("failure", "cancelled", "skipped", "neutral", "timed_out"):
            with self.assertRaises(ValueError):
                evaluate(self.runs+[dict(self.runs[0], run_attempt=2, conclusion=status)], "new", self.jobs)

    def test_workflow_success_cannot_hide_skipped_job(self):
        for jobs in ([], [dict(self.jobs(self.runs[0])[0], conclusion="skipped")],
                     [dict(self.jobs(self.runs[0])[0], head_sha="old")]):
            with self.assertRaises(ValueError):
                evaluate(self.runs, "new", lambda r: jobs)

    def test_history(self):
        with TemporaryDirectory() as tmp:
            a, b = [Path(tmp)/name for name in ("base", "new")]
            rel = Path("teaching/migrations/0001_initial.py")
            for root in (a,b):
                (root/rel).parent.mkdir(parents=True)
                (root/rel).write_text("base")
            history(a,b)
            (b/rel).write_text("changed")
            with self.assertRaises(ValueError):
                history(a,b)
            (b/rel).unlink()
            with self.assertRaises(ValueError):
                history(a,b)

    def test_review_operations(self):
        m = NS(app_label="test", name="0002", operations=[])
        for name in ("RemoveField", "DeleteModel", "RenameField", "RunPython", "RunSQL", "AlterField"):
            m.operations = [type(name, (), {})()]
            with self.assertRaises(ValueError):
                additive_plan([(m, False)])
        m.operations = [type("CreateModel", (), {})()]
        additive_plan([(m, False)])
        with self.assertRaises(ValueError):
            additive_plan([(m, True)])

    def test_only_simple_nullable_additions(self):
        f = NS(null=True, unique=False, primary_key=False, db_index=False, remote_field=None,
               has_default=lambda: False, has_db_default=lambda: False)
        op = type("AddField", (), {"field": f})()
        plan = [(NS(app_label="test", name="0002", operations=[op]), False)]
        additive_plan(plan)
        f.null = False
        with self.assertRaises(ValueError):
            additive_plan(plan)
