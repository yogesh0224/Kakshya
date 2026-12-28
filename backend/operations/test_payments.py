from datetime import timedelta

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIRequestFactory, force_authenticate

from authenticate.models import User
from .models import AdminAuditEvent, Institution, Subscription
from .payments import BillingView, today


class BillingTests(TestCase):
    def setUp(self):
        self.operator = User.objects.create(username="operator", is_staff=True)
        self.tutor = User.objects.create(username="teacher")
        self.plan = Subscription.objects.create(user=self.tutor, starts_at=timezone.now(), plan="teacher_monthly")
        self.school = Subscription.objects.create(institution=Institution.objects.create(name="Academy", code="ABC"),
                                                  starts_at=timezone.now(), plan="institution")
        self.issue = dict(action="issue", subscription=str(self.plan.pk), number="i-1",
                          amount="100.25", due=str(today()-timedelta(days=1)))

    def api(self, user=None, **data):
        factory = APIRequestFactory()
        request = factory.post("/", data, format="json") if "action" in data else factory.get("/", {"group": "tutors", **data})
        force_authenticate(request, user=user or self.operator)
        return BillingView.as_view()(request)

    def test_permissions_and_validation(self):
        self.assertEqual(self.api(self.tutor).status_code, 403)
        self.assertEqual(self.api(self.tutor, **self.issue).status_code, 403)
        for amount in ["0", "-1", "0.001", "NaN"]:
            self.assertEqual(self.api(**{**self.issue, "amount": amount}).status_code, 400)
        self.assertEqual(self.api().data["totals"]["billed"], 0)

    def test_partial_settlement_and_corrections(self):
        self.assertEqual(self.api(**self.issue).status_code, 200)
        self.assertEqual(self.api(**self.issue).status_code, 400)
        invoice = str(self.api().data["results"][0]["id"])
        receipt = dict(action="receive", invoice=invoice, amount="30.05", method="Bank",
                       received=str(today()), reference="tx1")
        self.assertEqual(self.api(**receipt).status_code, 200)
        self.assertEqual(self.api(**{**receipt, "reference": "TX1"}).status_code, 400)
        self.assertEqual(self.api(**{**receipt, "reference": "tx2", "amount": "70.21"}).status_code, 400)
        self.assertEqual(self.api(action="void", invoice=invoice, reason="error").status_code, 400)
        data = self.api(q="tx1", focus="partial").data
        self.assertEqual(data["totals"], dict(billed=10025, collected=3005, open=7020, overdue=7020))
        self.assertEqual(data["results"][0]["status"], "Overdue")
        self.assertEqual(self.api(**{**receipt, "reference": "tx2", "amount": "70.20"}).status_code, 200)
        paid = self.api(focus="paid").data
        self.assertEqual(paid["totals"]["open"], 0)
        for p in paid["results"][0]["payments"]:
            self.assertEqual(self.api(action="reverse", payment=str(p["id"]), invoice=invoice,
                                      reason="Correction").status_code, 200)
        self.assertEqual(self.api(action="void", invoice=invoice, reason="Duplicate").status_code, 200)
        self.assertEqual(self.api().data["totals"]["billed"], 0)
        self.assertEqual(self.api(focus="void").data["count"], 1)
        self.assertEqual(AdminAuditEvent.objects.count(), 6)

    def test_scopes_and_pages(self):
        for i in range(21):
            self.api(**{**self.issue, "subscription": str(self.school.pk), "number": f"B{i}"})
        self.assertEqual(self.api().data["count"], 0)
        data = self.api(group="institutions", q="ABC", page=2).data
        self.assertEqual(len(data["results"]), 1)
        self.assertEqual(data["totals"]["overdue"], 21*10025)
