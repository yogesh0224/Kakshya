"""Offline arithmetic/schema tests. No provider, DB or network."""
from decimal import Decimal
import json
from pathlib import Path
import unittest

from scripts.keop_cost_model import SURFACES, estimate, unique_object


def payload(**changes):
    return {
        "input_kind": "operator-assumptions", "currency": "USD",
        "monthly_budget": "100", "tax_percent": "0",
        "surfaces": {name: {"quantity": "0", "unit_rate": "0", "basis": "not-applicable"}
                     for name in SURFACES},
        **changes,
    }


def set_cost(data, name, qty, rate, basis="assumed"):
    data["surfaces"][name] = {"quantity": qty, "unit_rate": rate, "basis": basis}
    return data


class CostModelTests(unittest.TestCase):
    def test_exact_decimal_totals_before_rounding(self):
        data = payload(tax_percent="10")
        set_cost(data, "api_compute", "1", "0.005")
        set_cost(data, "api_memory", "1", "0.005")
        out = estimate(data)
        self.assertEqual(out["known_pre_tax_subtotal"], "0.01")
        self.assertEqual(out["estimated_monthly_total"], "0.01")
        self.assertEqual(out["status"], "COMPLETE_ASSUMPTIONS_ONLY")

    def test_unknown_inputs_never_become_zero_cost_or_safe_budget(self):
        data = set_cost(payload(), "outbound_transfer", None, "0.10", "unknown")
        result = estimate(data)
        self.assertEqual(result["status"], "INCOMPLETE_INPUTS")
        self.assertIsNone(result["estimated_monthly_total"])
        self.assertIsNone(result["estimated_budget_pct"])
        self.assertEqual(result["budget_signal"], "incomplete_estimate")
        self.assertEqual(result["missing_inputs"], ["outbound_transfer"])
        self.assertIn("tax_percent", estimate(payload(tax_percent=None))["missing_inputs"])

    def test_known_subtotal_can_exceed_budget_even_if_other_inputs_unknown(self):
        data = set_cost(payload(), "api_compute", "101", "1")
        set_cost(data, "outbound_transfer", None, None, "unknown")
        result = estimate(data)
        self.assertEqual(result["budget_signal"], "known_pre_tax_subtotal_at_or_above_budget")
        self.assertIsNone(result["estimated_monthly_total"])

    def test_budget_thresholds_use_unrounded_values(self):
        for cost, signal in (
            ("69.999", "below_advisory_threshold"), ("70", "warning_70_percent"),
            ("89.999", "warning_70_percent"), ("90", "critical_90_percent"),
            ("99.999", "critical_90_percent"), ("100", "known_pre_tax_subtotal_at_or_above_budget"),
        ):
            with self.subTest(cost=cost):
                self.assertEqual(estimate(set_cost(payload(), "api_compute", cost, "1"))["budget_signal"], signal)
        self.assertEqual(estimate(set_cost(payload(tax_percent="10"), "api_compute", "95", "1"))[
            "budget_signal"], "at_or_above_budget")

    def test_missing_extra_and_duplicate_fields_rejected(self):
        data = payload()
        del data["surfaces"]["object_backups"]
        with self.assertRaises(ValueError):
            estimate(data)
        data = payload()
        data["surfaces"]["private"] = {}
        with self.assertRaises(ValueError):
            estimate(data)
        with self.assertRaises(ValueError):
            unique_object([("quantity", "1"), ("quantity", "2")])

    def test_invalid_decimals_and_basis_fail_closed(self):
        for value in (True, 1, 1.0, "-1", "1e3", "NaN", " 1", "1.000000001", "9" * 100):
            with self.subTest(value=value), self.assertRaises(ValueError):
                estimate(set_cost(payload(), "api_compute", value, "1"))
        for basis, qty, rate in (("not-applicable", "1", "0"), ("unknown", "1", "1"),
                                 ("measured", None, "1"), ("secret", "1", "1")):
            with self.assertRaises(ValueError):
                estimate(set_cost(payload(), "api_compute", qty, rate, basis))
        with self.assertRaises(ValueError):
            estimate(set_cost(payload(input_kind="illustrative"), "api_compute", "1", "1", "measured"))
        for changes in ({"monthly_budget": "0"}, {"tax_percent": "101"}, {"currency": "secret"}):
            with self.assertRaises(ValueError):
                estimate(payload(**changes))

    def test_checked_in_example_is_illustrative_and_complete(self):
        path = Path(__file__).resolve().parents[1] / "docs/production/keop_cost_example.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        result = estimate(data)
        self.assertEqual(result["input_kind"], "illustrative")
        expected = sum(Decimal(r["quantity"]) * Decimal(r["unit_rate"])
                       for r in data["surfaces"].values())
        self.assertEqual(Decimal(result["estimated_monthly_total"]), expected)
        self.assertEqual(len(result["surfaces"]), len(SURFACES))

    def test_storage_and_operations_are_separate_units(self):
        data = set_cost(payload(), "original_objects", "10", "0.2")
        set_cost(data, "object_read_operations", "5", "0.1")
        set_cost(data, "outbound_transfer", "20", "0.05")
        result = estimate(data)
        self.assertEqual(result["estimated_monthly_total"], "3.50")
        rows = {row["surface"]: row for row in result["surfaces"]}
        self.assertEqual(rows["original_objects"]["unit"], "GiB-month")
        self.assertEqual(rows["object_read_operations"]["unit"], "1000 operations")
        self.assertEqual(rows["outbound_transfer"]["unit"], "GiB")
