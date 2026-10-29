from django.db.models import Q
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from classrooms.models import Classroom, ClassMembership

from .models import SupportCase


def serialize_support_case(case):
    return {
        "id": str(case.id),
        "category": case.category,
        "subject": case.subject,
        "message": case.message,
        "status": case.status,
        "resolution_note": case.resolution_note,
        "created_at": case.created_at,
        "updated_at": case.updated_at,
        "resolved_at": case.resolved_at,
        "classroom": (
            {
                "id": str(case.classroom_id),
                "name": case.classroom.name,
            }
            if case.classroom_id
            else None
        ),
        "assigned_to": (
            {
                "id": str(case.assigned_to_id),
                "name": case.assigned_to.display_name,
            }
            if case.assigned_to_id
            else None
        ),
    }


def user_can_reference_classroom(user, classroom):
    if classroom.created_by_id == user.id:
        return True
    return classroom.memberships.filter(
        user=user,
        status=ClassMembership.Status.ACTIVE,
    ).exists()


class SupportCaseListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        cases = (
            SupportCase.objects.filter(created_by=request.user)
            .select_related("classroom", "assigned_to")
            .order_by("-created_at")
        )
        return Response(
            {
                "count": cases.count(),
                "results": [serialize_support_case(case) for case in cases[:100]],
            }
        )

    def post(self, request):
        category = str(request.data.get("category", SupportCase.Category.OTHER)).strip().lower()
        subject = str(request.data.get("subject", "")).strip()
        message = str(request.data.get("message", "")).strip()
        classroom_id = str(request.data.get("classroom_id", "")).strip()

        if category not in {choice for choice, _ in SupportCase.Category.choices}:
            return Response({"detail": "Choose a valid support category."}, status=status.HTTP_400_BAD_REQUEST)
        if not subject or not message:
            return Response(
                {"detail": "Subject and message are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(subject) > 180:
            return Response({"detail": "Subject is too long."}, status=status.HTTP_400_BAD_REQUEST)
        if len(message) > 5000:
            return Response({"detail": "Message must be 5000 characters or fewer."}, status=status.HTTP_400_BAD_REQUEST)

        classroom = None
        if classroom_id:
            classroom = Classroom.objects.filter(id=classroom_id).first()
            if not classroom or not user_can_reference_classroom(request.user, classroom):
                return Response(
                    {"detail": "You cannot attach this classroom to the support case."},
                    status=status.HTTP_403_FORBIDDEN,
                )

        case = SupportCase.objects.create(
            created_by=request.user,
            classroom=classroom,
            category=category,
            subject=subject,
            message=message,
        )
        return Response(serialize_support_case(case), status=status.HTTP_201_CREATED)


class SupportCaseDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, case_id):
        case = (
            SupportCase.objects.filter(id=case_id, created_by=request.user)
            .select_related("classroom", "assigned_to")
            .first()
        )
        if not case:
            return Response({"detail": "Support case not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(serialize_support_case(case))
