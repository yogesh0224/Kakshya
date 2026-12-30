from django.db import transaction
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from authenticate.access import has_teaching_entitlement
from operations.models import InstitutionMembership
from teaching.models import TeachingSession
from .access import institution_role_allows_class_role, valid_resource_asset_provenance_q
from .models import (
    ClassAnnouncement, ClassJoinRequest, ClassMembership,
    ClassNotificationRead, Classroom, Resource,
)


def real_classroom_events(user):
    """Only events from currently accessible classes; never seeded or guessed."""
    members = list(
        ClassMembership.objects.filter(
            user=user, status=ClassMembership.Status.ACTIVE,
        )
        .exclude(classroom__operational_status=Classroom.OperationalStatus.ARCHIVED)
        .select_related("classroom")
    )

    # Notifications are a separate read surface: do not let a stale class
    # assignment disclose activity after institution permissions are revoked.
    # Match the checks used by the classroom directory without a per-class
    # institution query.
    institution_ids = {
        member.classroom.organization_id
        for member in members if member.classroom.organization_id
    }
    institution_roles = (
        dict(
            InstitutionMembership.objects.filter(
                user=user, institution_id__in=institution_ids,
                active=True, institution__active=True,
            ).values_list("institution_id", "role")
        )
        if institution_ids else {}
    )
    entitled_teacher = (
        has_teaching_entitlement(user)
        if any(
            member.classroom.organization_id
            and member.role == ClassMembership.Role.TEACHER
            for member in members
        )
        else False
    )

    def permitted(member):
        institution_id = member.classroom.organization_id
        return not institution_id or (
            institution_role_allows_class_role(
                institution_roles.get(institution_id), member.role,
            )
            and (
                member.role != ClassMembership.Role.TEACHER
                or entitled_teacher
            )
        )

    teacher_ids = [
        member.classroom_id for member in members
        if member.role == ClassMembership.Role.TEACHER and permitted(member)
    ]
    student_ids = [
        member.classroom_id for member in members
        if member.role == ClassMembership.Role.STUDENT and permitted(member)
    ]
    all_ids = list(set(teacher_ids + student_ids))
    events = []

    def add(kind, prefix, record, title, detail, target, moment, event_id=None):
        if moment:
            events.append({
                "id": event_id or prefix + str(record.id),
                "kind": kind,
                "title": title,
                "detail": detail,
                "time": moment.isoformat(),
                "target": target,
                "sort_key": moment,
            })

    for request in ClassJoinRequest.objects.filter(
        classroom__organization__isnull=True,
        classroom_id__in=teacher_ids, status=ClassJoinRequest.Status.PENDING,
    ).select_related("classroom", "user").order_by("-requested_at")[:60]:
        name = request.user.display_name or request.user.username
        add("students", "join:", request, "Student requested to join " + request.classroom.name,
            name + " is waiting for class approval.",
            f"/classes/{request.classroom_id}/students", request.requested_at)

    for request in ClassJoinRequest.objects.filter(
        classroom__organization__isnull=True,
        user=user, classroom_id__in=student_ids, status=ClassJoinRequest.Status.APPROVED,
    ).select_related("classroom").order_by("-resolved_at")[:60]:
        add("class", "approved:", request, "You joined " + request.classroom.name,
            "Your teacher approved your class request.",
            f"/student/classes/{request.classroom_id}", request.resolved_at)

    for announcement in ClassAnnouncement.objects.filter(
        classroom_id__in=all_ids,
    ).exclude(posted_by=user).select_related("classroom", "posted_by").order_by("-created_at")[:60]:
        to_student = announcement.classroom_id in student_ids
        add("announcement", "announcement:", announcement,
            "New announcement in " + announcement.classroom.name,
            announcement.text,
            (f"/student/classes/{announcement.classroom_id}" if to_student
             else f"/classes/{announcement.classroom_id}"),
            announcement.created_at)

    for resource in Resource.objects.filter(
        valid_resource_asset_provenance_q(),
        classroom_id__in=student_ids,
        visibility=Resource.Visibility.CLASS_VISIBLE,
        shared_at__isnull=False,
    ).select_related("classroom").order_by("-shared_at")[:60]:
        add("resource", "resource:", resource,
            "Material shared in " + resource.classroom.name,
            resource.name,
            f"/student/resources/{resource.id}", resource.shared_at,
            event_id=f"resource:{resource.id}:{resource.shared_at.isoformat()}",
        )

    for session in TeachingSession.objects.filter(
        classroom_id__in=student_ids, mode=TeachingSession.Mode.CLASSROOM,
        status=TeachingSession.Status.ACTIVE,
    ).select_related("classroom").order_by("-started_at")[:60]:
        add("live", "live:", session,
            session.classroom.name + " is teaching now",
            "Your teacher started the in-person class.",
            f"/student/classes/{session.classroom_id}/join", session.started_at)

    from operations.models import AcademicNotice
    from django.db.models import F
    # Previous and substitute teachers can receive their own change notification
    # without inheriting general access to that classroom.
    teacher_orgs = set(InstitutionMembership.objects.filter(
        user=user, active=True, role__in=['teacher','coordinator','owner'],
    ).values_list('institution_id', flat=True)) if has_teaching_entitlement(user) else set()
    for event in AcademicNotice.objects.filter(
        recipients__user=user, recipients__active=True, recipients__user__is_active=True,
        recipients__institution_id=F('institution_id'), institution__active=True,
    ).select_related('subject__classroom').order_by('-created_at')[:60]:
        if event.subject_id:
            room = event.subject.classroom
            if room.organization_id != event.institution_id or room.operational_status != 'active':
                continue
            if room.pk not in student_ids and event.institution_id not in teacher_orgs:
                continue
        add('class', 'academic:', event, event.title, event.detail, '/institution-routine', event.created_at)

    events.sort(key=lambda item: (item["sort_key"], item["id"]), reverse=True)
    result = events[:50]
    read_keys = set(ClassNotificationRead.objects.filter(
        user=user, event_id__in=[item["id"] for item in result],
    ).values_list("event_id", flat=True))
    for item in result:
        item.pop("sort_key", None)
        item["unread"] = item["id"] not in read_keys
    return result


class RealNotificationsView(APIView):
    def get(self, request):
        return Response({"notifications": real_classroom_events(request.user)})

    @transaction.atomic
    def patch(self, request):
        ids = request.data.get("ids")
        if not isinstance(ids, list) or len(ids) > 50 or any(
            not isinstance(value, str) or not value or len(value) > 160 for value in ids
        ):
            return Response({"detail": "Provide at most 50 notification IDs."}, status=400)
        allowed = {item["id"] for item in real_classroom_events(request.user)}
        if not set(ids).issubset(allowed):
            return Response(
                {"detail": "Some notifications are no longer accessible. Refresh first."},
                status=status.HTTP_403_FORBIDDEN,
            )
        for event_id in set(ids):
            ClassNotificationRead.objects.get_or_create(
                user=request.user, event_id=event_id,
            )
        return Response({"notifications": real_classroom_events(request.user)})
