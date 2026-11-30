"""Standalone material identity policy tests, no Django or database."""
import unittest
from types import SimpleNamespace

from backend.classrooms.material_identity import material_identity_changes


class MaterialIdentityTests(unittest.TestCase):
    def setUp(self):
        self.asset = SimpleNamespace(pk="original", kind="pdf")
        self.resource = SimpleNamespace(
            asset=self.asset, asset_id=self.asset.pk, kind="pdf", source_url="",
        )

    def test_names_visibility_and_empty_patch_do_not_change_identity(self):
        for attrs in ({}, {"name": "new name"}, {"visibility": "teacher-private"}):
            self.assertEqual(material_identity_changes(self.resource, attrs), ())

    def test_same_identity_is_not_a_replacement(self):
        self.assertEqual(material_identity_changes(self.resource, {
            "asset": SimpleNamespace(pk="original", kind="pdf"),
            "kind": "pdf", "source_url": "",
        }), ())

    def test_asset_replacement_or_detachment_is_identity_change(self):
        self.assertEqual(material_identity_changes(self.resource, {"asset": None}), ("asset_id",))
        self.assertEqual(material_identity_changes(self.resource, {
            "asset": SimpleNamespace(pk="another", kind="pdf"),
        }), ("asset_id",))

    def test_kind_and_link_replacement_are_identity_changes(self):
        self.assertEqual(material_identity_changes(self.resource, {
            "source_url": "https://example.test/material", "kind": "link",
        }), ("source_url", "kind"))

    def test_implicit_asset_kind_change_is_detected(self):
        self.assertEqual(material_identity_changes(self.resource, {
            "asset": SimpleNamespace(pk="another", kind="pptx"),
        }), ("asset_id", "kind"))

    def test_legacy_mismatched_kind_is_not_repaired_by_visibility_edit(self):
        self.resource.kind = "pptx"
        self.assertEqual(material_identity_changes(self.resource, {"visibility": "teacher-private"}), ())
        self.assertEqual(material_identity_changes(self.resource, {"asset": self.asset}), ("kind",))
