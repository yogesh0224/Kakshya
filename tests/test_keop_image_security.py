"""Synthetic scan evidence checks, no Docker or scanner execution."""
import unittest

from scripts.keop_image_security import (
    candidate_tag, candidate_identity, summarize_scan, inspect_sbom, scanner_command,
)

COMMIT = "a" * 40
IMAGE = "sha256:" + "b" * 64


def report():
    return {"SchemaVersion": 2, "ArtifactType": "container_image",
            "Metadata": {"ImageID": IMAGE, "OS": {"Family": "debian"}},
            "Results": [
                {"Class": "os-pkgs", "Type": "debian", "Packages": [{"Name": "libc6"}]},
                {"Class": "lang-pkgs", "Type": "python-pkg",
                 "Packages": [{"Name": n} for n in ("Django", "pip", "gunicorn")]},
            ]}


class ImageSecurityTests(unittest.TestCase):
    def test_exact_image_identity_and_tag(self):
        row = {"Id": IMAGE, "Os": "linux", "Config": {"Labels": {
            "org.opencontainers.image.revision": COMMIT}}}
        self.assertEqual(candidate_identity([row], COMMIT), IMAGE)
        self.assertEqual(candidate_tag(COMMIT), "kakshya-backend-candidate:" + "a" * 12)
        with self.assertRaises(ValueError):
            candidate_identity([row], "c" * 40)
        with self.assertRaises(ValueError):
            candidate_tag("latest")

    def test_clear_scan_requires_both_os_and_python_coverage(self):
        data = report()
        self.assertEqual(summarize_scan(data, IMAGE)["status"], "NO_REPORTED_FINDINGS_IN_SCANNED_SCOPE")
        data["Results"][1]["Packages"].pop()
        self.assertEqual(summarize_scan(data, IMAGE)["status"], "INCONCLUSIVE_COVERAGE")
        data = report()
        data["Results"][0]["Packages"] = []
        self.assertEqual(summarize_scan(data, IMAGE)["status"], "INCONCLUSIVE_COVERAGE")

    def test_all_severities_count_and_findings_override_partial(self):
        data = report()
        data["Results"][0]["Vulnerabilities"] = [
            {"Severity": severity, "VulnerabilityID": "synthetic-" + severity, "PkgName": "libc6"}
            for severity in ("UNKNOWN", "LOW", "MEDIUM", "HIGH", "CRITICAL")
        ]
        data["Results"].pop()
        out = summarize_scan(data, IMAGE)
        self.assertEqual(out["status"], "REVIEW_FINDINGS")
        self.assertEqual(out["finding_rows_total"], 5)
        self.assertEqual(set(out["finding_rows_by_severity"].values()), {1})

    def test_wrong_image_missing_results_and_malformed_findings_refused(self):
        for data in ({}, {**report(), "Results": None}):
            with self.assertRaises(ValueError):
                summarize_scan(data, IMAGE)
        with self.assertRaises(ValueError):
            summarize_scan(report(), "sha256:" + "c" * 64)
        data = report()
        data["Results"][0]["Vulnerabilities"] = [{"Severity": "HIGH"}]
        with self.assertRaises(ValueError):
            summarize_scan(data, IMAGE)

    def test_sbom_must_contain_components(self):
        good = {"bomFormat": "CycloneDX", "specVersion": "1.6", "components": [{"name": "pip"}]}
        self.assertEqual(inspect_sbom(good), 1)
        for invalid in ({}, {**good, "components": []}, {**good, "components": [{}]}):
            with self.assertRaises(ValueError):
                inspect_sbom(invalid)

    def test_scanner_uses_archive_all_packages_no_ignore_or_skip_updates(self):
        args = scanner_command("trivy", "candidate.tar", "result.json")
        self.assertEqual(args[:5], ["trivy", "--config=", "image", "--input", "candidate.tar"])
        self.assertIn("--list-all-pkgs", args)
        self.assertIn("os,library", args)
        self.assertIn("--ignorefile=", args)
        self.assertIn("UNKNOWN,LOW,MEDIUM,HIGH,CRITICAL", args)
        self.assertNotIn("--skip-db-update", args)
        self.assertNotIn("--ignore-unfixed", args)
