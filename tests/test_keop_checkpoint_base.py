"""Pure checkpoint proof tests: no Django, database, filesystem writes."""
import copy
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from classroom_access.checkpoint_base import issue_base_token, recover_verified_base, MAX_TOKEN_CHARS
from classroom_access.checkpoint_delta import reconstruct_checkpoint


class CheckpointBaseProofTests(unittest.TestCase):
    def setUp(self):
        fixture = json.loads((Path(__file__).parent / "fixtures" /
                              "keop-checkpoint-delta.json").read_text(encoding="utf-8"))
        self.base, self.next, self.delta = fixture["base"], fixture["next"], fixture["delta"]
        self.projected = copy.deepcopy(self.base)
        # Restore projection adds fields omitted by the submitted visit.
        self.projected["visits"][0].update(
            page=None, strokes_snapshot=[{"id": "persisted-ink", "points": []}],
            background_style_snapshot="grid",
        )
        self.projected["visits"][1].update(
            strokes_snapshot=[], background_style_snapshot="",
        )
        # Historical row absent from the submitted wire base, not deleted.
        self.projected["visits"].append({
            "kind": "whiteboard", "id": "board-1",
            "client_key": "board-visit:historical",
        })
        self.scope = dict(secret=b"test-only-key-not-for-production-" * 2,
                          session_id="lesson-a", revision=7,
                          turn={"shift_id": "shift", "teacher_id": "teacher",
                                "started_at": "2026-11-28T01:00:00+00:00",
                                "room_session_id": "room", "lobby_session_id": None})

    def issue(self, projected=None, base=None):
        return issue_base_token(self.projected if projected is None else projected,
                                self.base if base is None else base, **self.scope)

    def test_normalized_projection_recovers_exact_submitted_base_and_delta(self):
        token = self.issue()
        self.assertIsNotNone(token)
        self.assertLess(len(token), len(json.dumps(self.base)))
        verified = recover_verified_base(self.projected, token, **self.scope)
        self.assertEqual(verified, self.base)
        self.assertNotIn("strokes_snapshot", verified["visits"][0])
        delta = {**self.delta, "base_token": token}
        result = reconstruct_checkpoint(
            verified, delta, session_id=self.scope["session_id"],
            revision=self.scope["revision"], base_token=token,
        )
        self.assertEqual(result, self.next)
        self.assertEqual(len(self.projected["visits"]), 3)
        verified["boards"][0]["strokes"].clear()
        self.assertTrue(self.projected["boards"][0]["strokes"])

    def test_projection_order_and_subset_recover_exact_wire_order(self):
        projected = copy.deepcopy(self.projected)
        projected["boards"].reverse()
        token = self.issue(projected=projected)
        self.assertIsNotNone(token)
        self.assertEqual(recover_verified_base(projected, token, **self.scope), self.base)

    def test_missing_or_changed_content_cannot_issue_token(self):
        for change in (
            lambda p: p["boards"][0]["strokes"].clear(),
            lambda p: p["pages"].clear(),
            lambda p: p["visits"][0].update(id="board-2"),
            lambda p: p["stage"].update(page=2),
        ):
            projected = copy.deepcopy(self.projected)
            change(projected)
            self.assertIsNone(self.issue(projected=projected))
        base = copy.deepcopy(self.base)
        base["visits"][0]["page"] = 1
        self.assertIsNone(self.issue(base=base))
        base = copy.deepcopy(self.base)
        base["boards"][0]["unknown"] = True
        self.assertIsNone(self.issue(base=base))

    def test_changed_projection_scope_or_signature_rejects_base(self):
        token = self.issue()
        self.assertIsNotNone(token)
        for change in (
            lambda p: p["boards"][0]["strokes"].clear(),
            lambda p: p["pages"].clear(),
            lambda p: p["boards"].reverse(),
        ):
            projected = copy.deepcopy(self.projected)
            change(projected)
            with self.assertRaises(ValueError):
                recover_verified_base(projected, token, **self.scope)
        for scope in (
            {"revision": 8}, {"session_id": "other"}, {"secret": b"x" * 32},
            {"turn": {**self.scope["turn"], "teacher_id": "other"}},
            {"turn": {**self.scope["turn"], "room_session_id": "new-room"}},
        ):
            with self.assertRaises(ValueError):
                recover_verified_base(self.projected, token, **{**self.scope, **scope})
        for invalid in ("", "x" * (MAX_TOKEN_CHARS + 1), token + "x",
                        token[:-1] + ("0" if token[-1] != "0" else "1"),
                        "!.{}".format("0" * 64)):
            with self.assertRaises(ValueError):
                recover_verified_base(self.projected, invalid, **self.scope)

    def test_proof_distinguishes_boolean_and_numeric_json_values(self):
        submitted = copy.deepcopy(self.base)
        projected = copy.deepcopy(self.projected)
        submitted["boards"][0]["strokes"][0]["points"][0]["x"] = False
        projected["boards"][0]["strokes"][0]["points"][0]["x"] = 0
        self.assertIsNone(self.issue(projected=projected, base=submitted))
