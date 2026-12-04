"""Pure gate orchestration tests; no Git, Docker or database calls."""
import unittest
from unittest.mock import Mock

from scripts.keop_docker_gate import STAGES, verify

SHA = "a" * 40
STATE = (SHA, set())


class DockerGateTests(unittest.TestCase):
    def test_both_pass_but_release_holds(self):
        run = Mock(return_value=0)
        code, report = verify(lambda: STATE, run)
        self.assertEqual(code, 0)
        self.assertEqual(report["docker_gate"], "PASS")
        self.assertEqual(report["release_status"], "HOLD")
        self.assertEqual(report["database_runtime"], "NOT_RUN")
        self.assertEqual([call.args[0] for call in run.call_args_list],
                         [module for _, module in STAGES])

    def test_first_failure_blocks_backend(self):
        run = Mock(return_value=1)
        code, report = verify(lambda: STATE, run)
        self.assertEqual(code, 1)
        self.assertEqual(report["checks"], {"source_frontend": "FAIL", "backend_package": "NOT_RUN"})
        run.assert_called_once()

    def test_backend_unavailable_holds(self):
        code, report = verify(lambda: STATE, Mock(side_effect=[0, 2]))
        self.assertEqual(code, 2)
        self.assertEqual(report["checks"], {"source_frontend": "PASS", "backend_package": "HOLD"})
        self.assertEqual(report["docker_gate"], "HOLD")

    def test_head_changes_after_first_stage(self):
        read = Mock(side_effect=[STATE, STATE, ("b" * 40, set())])
        run = Mock(return_value=0)
        code, report = verify(read, run)
        self.assertEqual(code, 2)
        self.assertEqual(report["docker_gate"], "HOLD")
        run.assert_called_once()

    def test_tracked_changes_refuse_execution(self):
        run = Mock()
        code, report = verify(lambda: (SHA, {"src/App.jsx"}), run)
        self.assertEqual(code, 2)
        self.assertEqual(report["candidate"], SHA)
        run.assert_not_called()

    def test_only_explicit_wrapper_exception(self):
        state = (SHA, {"scripts/release_acceptance.cmd"})
        self.assertEqual(verify(lambda: state, Mock(return_value=0))[0], 2)
        self.assertEqual(verify(lambda: state, Mock(return_value=0), True)[0], 0)
        self.assertEqual(verify(lambda: (SHA, state[1] | {"src/App.jsx"}), Mock(), True)[0], 2)

    def test_missing_docker_is_hold(self):
        code, report = verify(lambda: STATE, Mock(side_effect=FileNotFoundError))
        self.assertEqual(code, 2)
        self.assertEqual(report["checks"]["source_frontend"], "HOLD")
        self.assertEqual(report["checks"]["backend_package"], "NOT_RUN")

    def test_change_between_stages_blocks_backend(self):
        read = Mock(side_effect=[STATE, STATE, STATE, (SHA, {"src/App.jsx"})])
        run = Mock(return_value=0)
        code, report = verify(read, run)
        self.assertEqual(code, 2)
        self.assertEqual(report["docker_gate"], "HOLD")
        run.assert_called_once()
