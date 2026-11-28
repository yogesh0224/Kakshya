"""Pure standard-library protocol fixtures: no Django imports or DB."""
import copy
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from classroom_access.checkpoint_delta import reconstruct_checkpoint


class CheckpointDeltaPrototypeTests(unittest.TestCase):
    def setUp(self):
        data = json.loads((Path(__file__).parent / "fixtures" / "keop-checkpoint-delta.json").read_text(encoding="utf-8"))
        self.base, self.next, self.delta = data["base"], data["next"], data["delta"]
        self.scope = dict(session_id=data["scope"]["sessionId"], revision=data["scope"]["revision"],
                          base_token=data["scope"]["baseToken"])

    def test_shared_fixture_reconstructs_exact_snapshot_and_detaches(self):
        original = copy.deepcopy(self.base)
        result = reconstruct_checkpoint(self.base, self.delta, **self.scope)
        self.assertEqual(result, self.next)
        self.assertEqual(result["boards"][1]["strokes"], [])
        result["boards"][0]["strokes"].clear()
        self.assertEqual(self.base, original)

    def test_rejects_stale_revision_other_lesson_or_unverified_base(self):
        for change in ({"revision": 8}, {"session_id": "other"}, {"base_token": "other"}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                reconstruct_checkpoint(self.base, self.delta, **{**self.scope, **change})

    def test_rejects_rebinding_duplicate_and_invalid_edit_shapes(self):
        mutations = [
            lambda d: d["changes"]["boards"]["updates"][0]["value"].update(id="board-1"),
            lambda d: d["changes"]["visits"]["updates"][1]["value"].update(client_key="board-visit:first"),
            lambda d: d["changes"]["boards"].update(base_count=3),
            lambda d: d["changes"]["boards"]["updates"][0].update(index=True),
            lambda d: d["changes"]["visits"]["updates"].reverse(),
            lambda d: d["changes"]["visits"]["updates"][1].update(index=4),
            lambda d: d["changes"].update(annotations={}),
        ]
        for mutate in mutations:
            changed = copy.deepcopy(self.delta)
            mutate(changed)
            with self.assertRaises(ValueError):
                reconstruct_checkpoint(self.base, changed, **self.scope)

    def test_stage_only_patch_preserves_all_collections(self):
        changed = {**self.delta, "changes": {}}
        result = reconstruct_checkpoint(self.base, changed, **self.scope)
        self.assertEqual(result, {**self.base, "stage": self.next["stage"]})
