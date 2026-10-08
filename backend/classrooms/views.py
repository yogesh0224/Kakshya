from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from authenticate.access import has_teaching_entitlement
from authenticate.models import User
from .access import active_membership, active_teacher_membership
from .models import Classroom, ClassMembership, Resource
from .serializers import (
    AddMembershipSerializer,
    ClassroomSerializer,
    MembershipSerializer,
    ResourceSerializer,
)


class ClassListCreateView(APIView):
    def get(self, request):
        classrooms = Classroom.objects.filter(
            memberships__user=request.user,
            memberships__status=ClassMembership.Status.ACTIVE,
        ).distinct()
        return Response(ClassroomSerializer(classrooms, many=True).data)

    @transaction.atomic
    def post(self, request):
        if not has_teaching_entitlement(request.user):
            return Response(
                {"detail": "Teaching access is required to create a class."},
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = ClassroomSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        classroom = serializer.save(created_by=request.user)
        ClassMembership.objects.create(
            classroom=classroom,
            user=request.user,
            role=ClassMembership.Role.TEACHER,
            status=ClassMembership.Status.ACTIVE,
        )
        return Response(
            ClassroomSerializer(classroom).data,
            status=status.HTTP_201_CREATED,
        )


class ClassDetailView(APIView):
    def get(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        if not active_membership(request.user, classroom):
            return Response(status=status.HTTP_403_FORBIDDEN)
        return Response(ClassroomSerializer(classroom).data)


class MembershipListCreateView(APIView):
    def get(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        if not active_teacher_membership(request.user, classroom):
            return Response(status=status.HTTP_403_FORBIDDEN)
        memberships = classroom.memberships.select_related("user").all()
        return Response(MembershipSerializer(memberships, many=True).data)

    def post(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        if not active_teacher_membership(request.user, classroom):
            return Response(status=status.HTTP_403_FORBIDDEN)

        serializer = AddMembershipSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = User.objects.get(email__iexact=serializer.validated_data["email"])
        membership, created = ClassMembership.objects.get_or_create(
            classroom=classroom,
            user=user,
            defaults={
                "role": serializer.validated_data["role"],
                "status": ClassMembership.Status.ACTIVE,
            },
        )
        if not created:
            membership.role = serializer.validated_data["role"]
            membership.status = ClassMembership.Status.ACTIVE
            membership.save(update_fields=["role", "status"])

        return Response(
            MembershipSerializer(membership).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class ResourceListCreateView(APIView):
    def get(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        membership = active_membership(request.user, classroom)
        if not membership:
            return Response(status=status.HTTP_403_FORBIDDEN)

        resources = classroom.resources.all()
        if membership.role != ClassMembership.Role.TEACHER:
            resources = resources.filter(visibility=Resource.Visibility.CLASS_VISIBLE)

        return Response(ResourceSerializer(resources, many=True).data)

    def post(self, request, class_id):
        classroom = get_object_or_404(Classroom, id=class_id)
        if not active_teacher_membership(request.user, classroom):
            return Response(status=status.HTTP_403_FORBIDDEN)

        serializer = ResourceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        resource = serializer.save(classroom=classroom, uploaded_by=request.user)
        return Response(ResourceSerializer(resource).data, status=status.HTTP_201_CREATED)
