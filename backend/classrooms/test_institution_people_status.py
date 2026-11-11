"""Read-only staff-visible member status for institution People."""
from types import SimpleNamespace
from uuid import uuid4

from django.test import SimpleTestCase

from .institution_views import readable_member


class InstitutionMemberStatusTests(SimpleTestCase):
    def test_inactive_user_is_identified_without_changing_membership(self):
        person = SimpleNamespace(
            id=uuid4(), display_name="Teacher Example",
            username="test-teacher", email="teacher@example.test",
            is_active=False,
        )
        membership = SimpleNamespace(
            id=uuid4(), user=person, role="teacher", active=True,
        )
        value = readable_member(membership)
        self.assertEqual(value["name"], "Teacher Example")
        self.assertTrue(value["active"])
        self.assertFalse(value["is_active"])
        self.assertEqual(value["role"], "teacher")

    def test_active_user_is_not_mislabeled_as_inactive(self):
        person = SimpleNamespace(
            id=uuid4(), display_name="Other Teacher",
            username="other-teacher", email="other@example.test",
            is_active=True,
        )
        membership = SimpleNamespace(
            id=uuid4(), user=person, role="teacher", active=True,
        )
        self.assertTrue(readable_member(membership)["is_active"])
