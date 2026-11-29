"""Pure source acceptance contract checks; never launch subprocesses or Django."""
import unittest
from scripts.keop_acceptance import (
    LOCAL_WRAPPER, SERVER_GATES, permitted_changes, server_gates_disabled, client_gate_disabled,
)


class KeopAcceptanceTests(unittest.TestCase):
    def test_only_explicit_local_wrapper_exception(self):
        self.assertTrue(permitted_changes(set()))
        self.assertFalse(permitted_changes({LOCAL_WRAPPER}))
        self.assertTrue(permitted_changes({LOCAL_WRAPPER}, True))
        self.assertFalse(permitted_changes({LOCAL_WRAPPER, "src/App.jsx"}, True))

    def test_server_gates_require_unique_literal_false(self):
        source = "\n".join(name + " = False" for name in SERVER_GATES)
        self.assertTrue(server_gates_disabled(source))
        self.assertFalse(server_gates_disabled(source.replace("False", "True", 1)))
        self.assertFalse(server_gates_disabled(source + "\n" + SERVER_GATES[0] + " = True"))
        self.assertFalse(server_gates_disabled(source.replace("False", "0", 1)))
        self.assertFalse(server_gates_disabled(""))

    def test_client_gate_requires_literal_false(self):
        source = "export const BOARD_INCREMENTAL_CHECKPOINTS_ENABLED = false\n"
        self.assertTrue(client_gate_disabled(source))
        self.assertFalse(client_gate_disabled(source.replace("false", "true")))
        self.assertFalse(client_gate_disabled(source + source))
        self.assertFalse(client_gate_disabled(""))
