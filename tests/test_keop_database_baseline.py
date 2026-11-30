"""Mock-only baseline tests; no Django or database driver is imported."""
import json
import unittest
from unittest.mock import Mock

from backend.operations.keop_db_baseline import (
    CLASS_VOLUME_SQL, TEACHER_VOLUME_SQL, SAMPLE_SQL, TEACHER_FULL_PLAN,
    TEACHER_SUMMARY_PLAN, STUDENT_INDEX_PLAN, collect, summarize_plan,
)


def plan():
    return [{"Plan": {"Node Type": "Sort", "Plan Rows": 20, "Plan Width": 100,
                     "Total Cost": 5.5, "Filter": "secret-user-id",
                     "Relation Name": "private_table", "Plans": [{"Alias": "secret"}]}}]


class DatabaseBaselineTests(unittest.TestCase):
    def test_empty_database_has_no_fake_plan_or_size(self):
        cursor = Mock()
        cursor.fetchone.return_value = None
        result = collect(cursor)
        self.assertEqual(result["memory_rows"], 0)
        self.assertEqual(result["estimated_plans"], {})
        self.assertIsNone(result["snapshot_sample"]["total_stored_bytes"])
        cursor.execute.assert_called_once_with(CLASS_VOLUME_SQL)

    def test_fixed_queries_bound_ids_and_sample_limit(self):
        cursor = Mock()
        cursor.fetchone.side_effect = [
            ("private-class", 120, 4, 160), ("private-teacher", 80),
            (100, 32, 1000, 20000), (plan(),), (json.dumps(plan()),), (plan(),),
        ]
        result = collect(cursor)
        self.assertEqual(result["memory_rows"], 160)
        self.assertEqual(result["largest_class_memory_rows"], 120)
        self.assertEqual(result["largest_teacher_history_in_selected_class"], 80)
        self.assertEqual(result["snapshot_sample"]["rows"], 100)
        self.assertEqual(len(result["estimated_plans"]), 3)
        self.assertEqual([x.args for x in cursor.execute.call_args_list], [
            (CLASS_VOLUME_SQL,), (TEACHER_VOLUME_SQL, ("private-class",)),
            (SAMPLE_SQL, ("private-class", 100)),
            (TEACHER_FULL_PLAN, ("private-class", "private-teacher")),
            (TEACHER_SUMMARY_PLAN, ("private-class", "private-teacher", 20)),
            (STUDENT_INDEX_PLAN, ("private-class",)),
        ])
        for secret in ("private-class", "private-teacher", "secret", "private_table"):
            self.assertNotIn(secret, json.dumps(result))

    def test_plan_summary_never_exports_filter_or_relation(self):
        self.assertEqual(summarize_plan(plan()), {
            "root_node": "Sort", "estimated_rows": 20,
            "estimated_row_width_bytes": 100, "estimated_total_cost": 5.5,
        })
        raw = plan()
        raw[0]["Plan"]["Node Type"] = "unexpected private string"
        self.assertEqual(summarize_plan(raw)["root_node"], "other")

    def test_invalid_planner_estimates_rejected(self):
        for value in (True, -1, float("nan"), float("inf"), "12"):
            raw = plan()
            raw[0]["Plan"]["Total Cost"] = value
            with self.subTest(value=value), self.assertRaises(ValueError):
                summarize_plan(raw)

    def test_plan_queries_never_execute_selects_for_explain(self):
        for sql in (TEACHER_FULL_PLAN, TEACHER_SUMMARY_PLAN, STUDENT_INDEX_PLAN):
            self.assertTrue(sql.strip().startswith("EXPLAIN (FORMAT JSON, ANALYZE FALSE)"))
        for sql in (CLASS_VOLUME_SQL, TEACHER_VOLUME_SQL):
            self.assertTrue(sql.strip().startswith("SELECT"))
        self.assertIn("LIMIT %s", SAMPLE_SQL)
