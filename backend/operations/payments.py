"""Staff-only invoice and receipt register. No payment processor calls."""
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import F, Q, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Invoice, Payment, Subscription
from .services import record_admin_action


def today():
    return timezone.localdate(timezone=ZoneInfo("Asia/Kathmandu"))


def require(condition, message):
    if not condition:
        raise ValidationError({"detail": message})


def field(data, key, validator):
    try:
        return validator.run_validation(data.get(key))
    except ValidationError:
        raise ValidationError({"detail": f"Invalid {key}. {validator_message(key)}"})


def validator_message(key):
    if key in ("number", "reference"):
        return "Use letters, digits, dots, slashes, underscores or hyphens."
    if key == "amount":
        return "Use a positive amount with up to two decimal places."
    return "Check the entry and try again."


def invoice_data(row, day):
    plan = row.subscription
    owner = plan.institution or plan.user
    payments = sorted(row.payments.all(), key=lambda p: p.created_at, reverse=True)
    paid = sum(p.amount for p in payments if not p.reversal_reason)
    status = ("Void" if row.void_reason else "Paid" if paid == row.amount else
              "Overdue" if row.due < day else "Partial" if paid else "Unpaid")
    return dict(id=row.pk, number=row.number, plan=row.plan, due=row.due, amount=row.amount,
                created_at=row.created_at, paid=paid, status=status, reason=row.void_reason,
                name=owner.name if plan.institution_id else owner.display_name or owner.username,
                contact=owner.code if plan.institution_id else owner.email or owner.username,
                payments=[dict(id=p.pk, reference=p.reference, received=p.received, amount=p.amount,
                               method=p.method, reason=p.reversal_reason) for p in payments])


class BillingView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        params = request.query_params
        day = today()
        org = params.get("group") == "institutions"
        require(params.get("group") in ("institutions", "tutors"), "Choose a billing group.")
        rows = Invoice.objects.filter(subscription__institution__isnull=not org)
        term = params.get("q", "").strip()
        if term:
            owner = (Q(subscription__institution__name__icontains=term) |
                     Q(subscription__institution__code__icontains=term)) if org else (
                     Q(subscription__user__display_name__icontains=term) |
                     Q(subscription__user__username__icontains=term) |
                     Q(subscription__user__email__icontains=term))
            matches = Payment.objects.filter(reference__icontains=term).values("invoice_id")
            rows = rows.filter(owner | Q(number__icontains=term) | Q(pk__in=matches))
        rows = rows.annotate(paid=Sum("payments__amount", filter=Q(payments__reversal_reason=""), default=0))
        valid = Q(void_reason="")
        due = valid & Q(paid__lt=F("amount"))
        filters = {"all": Q(), "open": due, "paid": valid & Q(paid=F("amount")),
                   "partial": due & Q(paid__gt=0), "overdue": due & Q(due__lt=day), "void": ~valid}
        focus = params.get("focus", "all")
        require(focus in filters, "Choose a valid invoice filter.")
        active = rows.filter(valid)
        totals = active.aggregate(
            billed=Sum("amount", default=0),
            collected=Sum("paid", default=0),
            overdue=Sum(F("amount") - F("paid"), filter=Q(due__lt=day), default=0),
        )
        totals["open"] = totals["billed"] - totals["collected"]
        rows = rows.filter(filters[focus])
        count = rows.count()
        limit = 20
        page = min(field({"page": params.get("page", 1)}, "page", serializers.IntegerField(min_value=1)),
                   max(1, (count + limit - 1) // limit))
        order = "due" if focus in ("open", "overdue", "partial") else "-created_at"
        records = (rows.select_related("subscription__user", "subscription__institution")
                   .prefetch_related("payments").order_by(order, "pk")[(page-1)*limit:page*limit])
        return Response(dict(results=[invoice_data(row, day) for row in records], totals=totals,
                             count=count, page=page, limit=limit, today=day))

    @transaction.atomic
    def post(self, request):
        data = request.data
        require(isinstance(data, dict), "Invalid billing request.")
        action = data.get("action")
        require(action in ("issue", "receive", "reverse", "void"), "Choose a billing action.")
        if action in ("issue", "receive"):
            amount = int(field(data, "amount", serializers.DecimalField(
                max_digits=11, decimal_places=2, min_value=0)) * 100)
            require(amount > 0, "Enter a positive amount.")
            key = "number" if action == "issue" else "reference"
            code = field(data, key, serializers.RegexField(r"^[a-zA-Z0-9._/-]+$",
                         max_length=48 if action == "issue" else 64)).upper()
        else:
            reason = field(data, "reason", serializers.CharField(max_length=200))
        meta = {}
        if action == "issue":
            subscription = get_object_or_404(Subscription.objects.select_for_update(),
                                             pk=field(data, "subscription", serializers.UUIDField()))
            invoice, created = Invoice.objects.get_or_create(number=code, defaults=dict(
                subscription=subscription, plan=subscription.get_plan_display(), amount=amount,
                due=field(data, "due", serializers.DateField())))
            require(created, "Invoice number already in use.")
            meta["amount_paisa"] = amount
        else:
            invoice = get_object_or_404(Invoice.objects.select_for_update(),
                                        pk=field(data, "invoice", serializers.UUIDField()))
            require(not invoice.void_reason, "This invoice was voided.")
            receipts = invoice.payments.filter(reversal_reason="")
            paid = receipts.aggregate(total=Sum("amount", default=0))["total"]
            if action == "receive":
                received = field(data, "received", serializers.DateField())
                require(received <= today(), "The payment date cannot be in the future.")
                require(amount <= invoice.amount - paid, "Payment exceeds the outstanding balance.")
                method = field(data, "method", serializers.ChoiceField(["Bank", "Cash", "Wallet", "Card", "Other"]))
                payment, created = Payment.objects.get_or_create(reference=code, defaults=dict(
                    invoice=invoice, amount=amount, method=method, received=received))
                require(created, "Payment reference already recorded.")
                meta.update(payment=str(payment.pk), amount_paisa=amount, method=method)
            elif action == "reverse":
                payment = get_object_or_404(receipts, pk=field(data, "payment", serializers.UUIDField()))
                payment.reversal_reason = reason
                payment.save(update_fields=["reversal_reason"])
                meta.update(payment=str(payment.pk), amount_paisa=payment.amount, reason=reason)
            else:
                require(not paid, "Reverse recorded payments before voiding this invoice.")
                invoice.void_reason = reason
                invoice.save(update_fields=["void_reason"])
                meta["reason"] = reason
        record_admin_action(actor=request.user, action="billing." + action, target_type="invoice",
                            target_id=invoice.pk, summary=f"Invoice {invoice.number} · {action}", metadata=meta)
        return Response({"number": invoice.number})
