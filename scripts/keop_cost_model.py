"""Offline monthly cost arithmetic, not a provider invoice or capacity test.

Explicit decimal strings, fixed billing surfaces, no credentials, network,
Django, provider integration or implicit zero for unavailable inputs.
"""
import argparse
from decimal import Decimal, localcontext, ROUND_HALF_UP
import json
import re
import sys

MAX_INPUT_BYTES = 32768
NUMBER = re.compile(r"(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,8})?\Z")
CURRENCY = re.compile(r"[A-Z]{3}\Z")
SURFACES = {
    "api_compute": "vCPU-hour",
    "api_memory": "GiB-hour",
    "database_compute": "vCPU-hour",
    "database_memory": "GiB-hour",
    "database_storage": "GiB-month",
    "redis_compute": "vCPU-hour",
    "redis_memory": "GiB-hour",
    "original_objects": "GiB-month",
    "derivative_objects": "GiB-month",
    "object_versions_and_orphans": "GiB-month",
    "database_backups": "GiB-month",
    "object_backups": "GiB-month",
    "object_read_operations": "1000 operations",
    "object_write_operations": "1000 operations",
    "outbound_transfer": "GiB",
    "fixed_and_other_charges": "month",
}
INPUT_KINDS = frozenset({"illustrative", "operator-assumptions"})
BASIS = frozenset({"measured", "assumed", "not-applicable", "unknown"})


def amount(value):
    if not isinstance(value, str) or not NUMBER.fullmatch(value):
        raise ValueError("Expected bounded nonnegative decimal string.")
    return Decimal(value)


def exact(value):
    return format(value, "f")


def money(value):
    # Display at two decimals for planning only, not currency-specific
    # invoice rounding. Totals and thresholds use unrounded arithmetic.
    return exact(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def estimate(payload):
    if not isinstance(payload, dict) or set(payload) != {
        "input_kind", "currency", "monthly_budget", "tax_percent", "surfaces",
    }:
        raise ValueError("Invalid cost model fields.")
    kind = payload["input_kind"]
    currency = payload["currency"]
    if not isinstance(kind, str) or kind not in INPUT_KINDS:
        raise ValueError("Invalid input kind.")
    if not isinstance(currency, str) or not CURRENCY.fullmatch(currency):
        raise ValueError("Expected three-letter currency label.")
    budget = amount(payload["monthly_budget"])
    if budget <= 0:
        raise ValueError("Monthly budget must be positive.")
    tax = None if payload["tax_percent"] is None else amount(payload["tax_percent"])
    if tax is not None and tax > 100:
        raise ValueError("Tax percentage must be between 0 and 100.")
    surfaces = payload["surfaces"]
    if not isinstance(surfaces, dict) or set(surfaces) != set(SURFACES):
        raise ValueError("Supply every fixed billing surface.")
    lines = []
    missing = []
    with localcontext() as ctx:
        ctx.prec = 64
        subtotal = Decimal(0)
        for label, unit in SURFACES.items():
            row = surfaces[label]
            if not isinstance(row, dict) or set(row) != {"quantity", "unit_rate", "basis"}:
                raise ValueError("Invalid billing surface: " + label)
            basis = row["basis"]
            if not isinstance(basis, str) or basis not in BASIS:
                raise ValueError("Invalid evidence basis: " + label)
            qty = None if row["quantity"] is None else amount(row["quantity"])
            rate = None if row["unit_rate"] is None else amount(row["unit_rate"])
            if basis == "not-applicable":
                if qty != 0 or rate != 0:
                    raise ValueError("Not-applicable surface requires explicit zero quantity and rate.")
                cost = Decimal(0)
            elif basis == "unknown":
                if qty is not None and rate is not None:
                    raise ValueError("Unknown surface must have a missing quantity or rate.")
                cost = None
            else:
                if qty is None or rate is None:
                    raise ValueError("Measured or assumed surface requires quantity and rate.")
                if kind == "illustrative" and basis == "measured":
                    raise ValueError("Illustrative input cannot claim measured basis.")
                cost = qty * rate
            if cost is None:
                missing.append(label)
            else:
                subtotal += cost
            lines.append({
                "surface": label, "unit": unit, "basis": basis,
                "quantity": None if qty is None else exact(qty),
                "unit_rate": None if rate is None else exact(rate),
                "estimated_pre_tax_cost": None if cost is None else money(cost),
            })
        if tax is None:
            missing.append("tax_percent")
        total = subtotal * (1 + tax / 100) if not missing else None
        ratio = total * 100 / budget if total is not None else None
        # Known subtotal is a lower bound only under nonnegative charges and
        # the supplied assumptions; discounts and tiered pricing not modeled.
        if subtotal >= budget:
            signal = "known_pre_tax_subtotal_at_or_above_budget"
        elif total is None:
            signal = "incomplete_estimate"
        elif total >= budget:
            signal = "at_or_above_budget"
        elif total * 10 >= budget * 9:
            signal = "critical_90_percent"
        elif total * 10 >= budget * 7:
            signal = "warning_70_percent"
        else:
            signal = "below_advisory_threshold"
        return {
            "status": "COMPLETE_ASSUMPTIONS_ONLY" if total is not None else "INCOMPLETE_INPUTS",
            "input_kind": kind, "currency": currency,
            "monthly_budget": money(budget),
            "known_pre_tax_subtotal": money(subtotal),
            "estimated_monthly_total": None if total is None else money(total),
            "estimated_budget_pct": None if ratio is None else money(ratio),
            "budget_signal": signal, "missing_inputs": missing,
            "surfaces": lines,
            "not_certified": ["provider_pricing_or_invoice", "actual_billed_usage",
                              "capacity_or_performance", "discounts_credits_tiers_and_minimums",
                              "currency_conversion", "tax_applicability"],
        }


def unique_object(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError("Duplicate JSON field.")
        obj[key] = value
    return obj


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", help="Local JSON assumption file; no secrets.")
    args = parser.parse_args(argv)
    try:
        with open(args.input, "rb") as stream:
            raw = stream.read(MAX_INPUT_BYTES + 1)
        if len(raw) > MAX_INPUT_BYTES:
            raise ValueError("Input too large.")
        result = estimate(json.loads(raw.decode("utf-8"), object_pairs_hook=unique_object))
    except (OSError, ValueError, TypeError, RecursionError):
        print("Cost estimate unavailable; review local input schema and decimal fields.", file=sys.stderr)
        return 1
    print(json.dumps(result, indent=2, allow_nan=False))
    return 0 if result["status"] == "COMPLETE_ASSUMPTIONS_ONLY" else 2


if __name__ == "__main__":
    raise SystemExit(main())
