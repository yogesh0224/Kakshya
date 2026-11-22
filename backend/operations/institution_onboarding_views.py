"""Institution onboarding: an application is not an authorization grant.

No payment processing or customer-controlled subscription activation occurs
here. A human platform operator verifies the applicant's authority before
issuing a time-bounded institution access record.
"""
import re
import secrets
from datetime import timedelta

from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from authenticate.models import EmailVerificationState, User

from .billing_views import serialize_institution, serialize_subscription
from .models import Institution, InstitutionAccessRequest, InstitutionMembership, Subscription
from .services import record_admin_action


MAX_SEATS = 500
MAX_APPLICATION_MESSAGE = 1000
MAX_CONTACT_PHONE_INPUT = 40
MAX_REVIEW_NOTE = 500
MAX_DURATION_DAYS = 365


def verified_contact(user):
    """Require proof of the current account email, not just an active login."""
    if not user or not user.is_active or not user.email:
        return False
    return EmailVerificationState.objects.filter(
        user=user, verified_at__isnull=False,
        verified_email__iexact=user.email,
    ).exists()


def bounded_integer(raw, *, lower=1, upper=MAX_SEATS):
    # Do not silently coerce booleans or decimals to seat counts.
    if isinstance(raw, bool) or not re.fullmatch(r"[0-9]{1,5}", str(raw)):
        return None
    value = int(raw)
    return value if lower <= value <= upper else None


def normalized_contact_phone(value):
    """Require an explicit international country code (E.164).

    Allow spacing, hyphens and parentheses only for input readability.
    Store a canonical +<country code><number> string; never log the raw value.
    """
    if not isinstance(value, str) or len(value) > MAX_CONTACT_PHONE_INPUT:
        return None
    canonical = re.sub(r"[\\s().-]", "", value.strip())
    return canonical if re.fullmatch(r"\\+[1-9][0-9]{7,14}", canonical) else None


def public_application(record):
    return {
        "id": str(record.id),
        "institution_name": record.institution_name,
        "contact_email": record.contact_email,
        "contact_phone": record.contact_phone,
        "requested_teacher_seats": record.requested_teacher_seats,
        "message": record.message,
        "status": record.status,
        # Reviewer verification details are internal; never disclose them
        # through the applicant-facing status endpoint.
        "institution_id": str(record.institution_id) if record.institution_id else None,
        "created_at": record.created_at,
        "reviewed_at": record.reviewed_at,
    }


def operator_application(record):
    item = public_application(record)
    item["review_note"] = record.review_note
    item["requester"] = {
        "id": str(record.requester_id),
        "name": record.requester.display_name or record.requester.username,
        "email": record.requester.email,
        "email_verified": verified_contact(record.requester),
        "is_active": record.requester.is_active,
    }
    return item


class MyInstitutionAccessRequestsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        records = InstitutionAccessRequest.objects.filter(
            requester=request.user,
        ).order_by("-created_at")[:20]
        return Response({
            "results": [public_application(item) for item in records],
        }, headers={"Cache-Control": "private, no-store"})

    def post(self, request):
        name = request.data.get("institution_name")
        contact = request.data.get("contact_email")
        phone = normalized_contact_phone(request.data.get("contact_phone"))
        message = request.data.get("message", "")
        seats = bounded_integer(request.data.get("requested_teacher_seats", 1))
        if not verified_contact(request.user):
            return Response(
                {"detail": "Verify your Kakshya account email before requesting institution access."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if not isinstance(name, str) or not 2 <= len(name.strip()) <= 180:
            return Response(
                {"detail": "Enter the institution name (2–180 characters)."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not isinstance(contact, str) or len(contact.strip()) > 254:
            return Response({"detail": "Enter a valid institutional contact email."},
                            status=status.HTTP_400_BAD_REQUEST)
        contact = contact.strip().lower()
        try:
            validate_email(contact)
        except ValidationError:
            return Response({"detail": "Enter a valid institutional contact email."},
                            status=status.HTTP_400_BAD_REQUEST)
        if not phone:
            return Response(
                {"detail": "Enter a contact phone with country code, e.g. +977 9812345678."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if seats is None:
            return Response({"detail": "Choose between 1 and 500 teacher seats."},
                            status=status.HTTP_400_BAD_REQUEST)
        if not isinstance(message, str) or len(message.strip()) > MAX_APPLICATION_MESSAGE:
            return Response({"detail": "The request note must be 1,000 characters or less."},
                            status=status.HTTP_400_BAD_REQUEST)

        # Serialise requests from the same account and also keep a partial
        # DB uniqueness constraint as defense against concurrent submissions.
        with transaction.atomic():
            User.objects.select_for_update().only("id").get(pk=request.user.pk)
            pending = InstitutionAccessRequest.objects.filter(
                requester=request.user, status=InstitutionAccessRequest.Status.PENDING,
            ).first()
            if pending:
                return Response({
                    "detail": "An institution request is already awaiting review.",
                    "request_id": str(pending.id),
                }, status=status.HTTP_409_CONFLICT)
            created = InstitutionAccessRequest.objects.create(
                requester=request.user,
                institution_name=name.strip(), contact_email=contact,
                contact_phone=phone, requested_teacher_seats=seats, message=message.strip(),
            )
        return Response(public_application(created), status=status.HTTP_201_CREATED,
                        headers={"Cache-Control": "private, no-store"})


class AdminInstitutionAccessRequestListView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        selected = request.query_params.get("status", "pending")
        valid = {s for s in InstitutionAccessRequest.Status.values}
        if selected not in valid | {"all"}:
            return Response({"detail": "Unknown application status."},
                            status=status.HTTP_400_BAD_REQUEST)
        records = InstitutionAccessRequest.objects.select_related(
            "requester", "institution",
        ).order_by("-created_at")
        if selected != "all":
            records = records.filter(status=selected)
        return Response({
            "count": records.count(),
            "results": [operator_application(item) for item in records[:100]],
        }, headers={"Cache-Control": "private, no-store"})


class AdminInstitutionAccessDecisionView(APIView):
    permission_classes = [IsAdminUser]

    @transaction.atomic
    def post(self, request, request_id, action):
        if action not in ("approve", "decline"):
            return Response(status=status.HTTP_404_NOT_FOUND)
        application = InstitutionAccessRequest.objects.select_for_update().select_related(
            "requester",
        ).filter(pk=request_id).first()
        if not application:
            return Response({"detail": "Institution application not found."},
                            status=status.HTTP_404_NOT_FOUND)
        if application.status != InstitutionAccessRequest.Status.PENDING:
            return Response({"detail": "This application has already been reviewed."},
                            status=status.HTTP_409_CONFLICT)

        note = request.data.get("review_note", "")
        if not isinstance(note, str) or not 10 <= len(note.strip()) <= MAX_REVIEW_NOTE:
            return Response({
                "detail": "Record a 10–500 character review reason (do not include secrets).",
            }, status=status.HTTP_400_BAD_REQUEST)
        now = timezone.now()

        if action == "decline":
            application.status = InstitutionAccessRequest.Status.DECLINED
            application.review_note = note.strip()
            application.reviewed_by = request.user
            application.reviewed_at = now
            application.save(update_fields=[
                "status", "review_note", "reviewed_by", "reviewed_at", "updated_at",
            ])
            record_admin_action(
                actor=request.user, action="institution.application.declined",
                target_type="institution_access_request", target_id=application.id,
                summary="Declined institution access request.",
                metadata={"requester_id": str(application.requester_id)},
            )
            return Response(operator_application(application),
                            headers={"Cache-Control": "private, no-store"})

        # This checkbox is operator acknowledgment, not automatic proof.
        # It must be supported by a real out-of-band legitimacy check.
        if request.data.get("authority_verified") is not True:
            return Response({
                "detail": "Confirm you independently verified the institution representative's authority.",
            }, status=status.HTTP_400_BAD_REQUEST)
        owner = User.objects.select_for_update().get(pk=application.requester_id)
        if owner.is_staff or not verified_contact(owner):
            return Response({
                "detail": "The applicant must have an active, verified non-staff Kakshya account.",
            }, status=status.HTTP_409_CONFLICT)
        if Institution.objects.filter(name__iexact=application.institution_name).exists():
            return Response({
                "detail": "An institution with this name already exists. Resolve the duplicate manually.",
            }, status=status.HTTP_409_CONFLICT)

        plan = request.data.get("plan", Subscription.Plan.PILOT)
        if plan not in (Subscription.Plan.PILOT, Subscription.Plan.INSTITUTION):
            return Response({"detail": "Choose Pilot or Institution."},
                            status=status.HTTP_400_BAD_REQUEST)
        seats = bounded_integer(request.data.get(
            "teacher_seats", application.requested_teacher_seats,
        ))
        days = bounded_integer(request.data.get("duration_days", 30),
                               lower=1, upper=MAX_DURATION_DAYS)
        if seats is None or days is None:
            return Response({
                "detail": "Choose 1–500 teacher seats and 1–365 days of access.",
            }, status=status.HTTP_400_BAD_REQUEST)

        # Securely generated unique code, never a guessable join token.
        # The institution code is an identifier, not a login credential.
        org = Institution.objects.create(
            name=application.institution_name,
            code=secrets.token_hex(12).upper(),
            contact_email=application.contact_email,
            contact_phone=application.contact_phone,
            active=True, created_by=request.user,
        )
        InstitutionMembership.objects.create(
            institution=org, user=owner,
            role=InstitutionMembership.Role.OWNER, active=True,
        )
        grant = Subscription.objects.create(
            institution=org,
            plan=plan,
            status=(Subscription.Status.TRIALING if plan == Subscription.Plan.PILOT
                    else Subscription.Status.ACTIVE),
            teacher_seats=seats, starts_at=now,
            ends_at=now + timedelta(days=days),
            notes="Manual operator-issued access via approved application.",
            managed_by=request.user,
        )
        application.status = InstitutionAccessRequest.Status.APPROVED
        application.institution = org
        application.review_note = note.strip()
        application.reviewed_by = request.user
        application.reviewed_at = now
        application.save(update_fields=[
            "status", "institution", "review_note", "reviewed_by",
            "reviewed_at", "updated_at",
        ])
        record_admin_action(
            actor=request.user, action="institution.application.approved",
            target_type="institution", target_id=org.id,
            summary=f"Approved institutional onboarding for {org.name}.",
            metadata={
                "request_id": str(application.id),
                "requester_id": str(owner.id),
                "subscription_id": str(grant.id),
                "plan": grant.plan, "status": grant.status,
                "teacher_seats": seats, "duration_days": days,
                "authority_verified": True,
            },
        )
        return Response({
            "application": operator_application(application),
            "institution": serialize_institution(org),
            "subscription": serialize_subscription(grant),
        }, status=status.HTTP_201_CREATED,
           headers={"Cache-Control": "private, no-store"})


class AdminInstitutionOwnerProvisionView(APIView):
    """Recover legacy, ownerless institutions without issuing a subscription.

    The staff operator must independently verify institutional authority.
    Once assigned, ownership cannot be casually transferred via this route.
    """
    permission_classes = [IsAdminUser]

    @transaction.atomic
    def post(self, request, institution_id):
        org = Institution.objects.select_for_update().filter(pk=institution_id).first()
        if not org:
            return Response({"detail": "Institution not found."},
                            status=status.HTTP_404_NOT_FOUND)
        if org.memberships.filter(role=InstitutionMembership.Role.OWNER, active=True).exists():
            return Response({"detail": "This institution already has an owner. Use the formal ownership recovery process."},
                            status=status.HTTP_409_CONFLICT)
        note = request.data.get("review_note", "")
        if not isinstance(note, str) or not 10 <= len(note.strip()) <= MAX_REVIEW_NOTE:
            return Response({"detail": "Enter a 10–500 character authority-verification note."},
                            status=status.HTTP_400_BAD_REQUEST)
        if request.data.get("authority_verified") is not True:
            return Response({"detail": "Confirm that the person is authorized to represent the institution."},
                            status=status.HTTP_400_BAD_REQUEST)
        identifier = request.data.get("owner_email")
        if not isinstance(identifier, str) or not identifier.strip() or len(identifier) > 254:
            return Response({"detail": "Enter the existing owner's verified account email."},
                            status=status.HTTP_400_BAD_REQUEST)
        matches = list(User.objects.select_for_update().filter(
            email__iexact=identifier.strip(),
        ).order_by("id")[:2])
        if len(matches) != 1:
            return Response({
                "detail": "Owner email must identify exactly one existing Kakshya account.",
            }, status=status.HTTP_409_CONFLICT)
        user = matches[0]
        if user.is_staff or not verified_contact(user):
            return Response({"detail": "Owner must have a verified, active, non-staff Kakshya account."},
                            status=status.HTTP_409_CONFLICT)

        prior = org.memberships.filter(user=user).first()
        previous_role = prior.role if prior else None
        membership, created = InstitutionMembership.objects.update_or_create(
            institution=org, user=user,
            defaults={"role": InstitutionMembership.Role.OWNER, "active": True},
        )
        # Audited within the same transaction: no silent privilege escalation
        # when an operator's audit write fails.
        record_admin_action(
            actor=request.user, action="institution.owner_assigned",
            target_type="institution", target_id=org.id,
            summary=f"Assigned verified institution owner for {org.name}.",
            metadata={
                "user_id": str(user.id),
                "membership_id": str(membership.id),
                "was_existing_member": not created,
                "previous_role": previous_role,
                "authority_verified": True,
                "review_note": note.strip(),
            },
        )
        return Response(serialize_institution(org),
                        headers={"Cache-Control": "private, no-store"})
