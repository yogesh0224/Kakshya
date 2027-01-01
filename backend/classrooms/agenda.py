from django.db import transaction
from django.shortcuts import get_object_or_404
from datetime import timedelta

from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import ClassMembership
from .planning import AcademicPlan, clock, slot_data, subjects_for, staff, periods
from .private_responses import PrivateClassroomResponseMixin


class MyInstitutionRoutine(PrivateClassroomResponseMixin, APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        today = clock().date()
        try:
            offset = min(52, max(0, int(request.query_params.get('week', 0))))
        except ValueError:
            return Response({'detail': 'Invalid week.'}, status=400)
        start = today + timedelta(weeks=offset)
        results = []
        can_teach = False
        for member in request.user.institution_memberships.filter(
                active=True, institution__active=True, user__is_active=True).select_related('institution'):
            org = member.institution
            student = member.role == 'student'
            if not student and not staff(org).filter(pk=member.pk).exists():
                continue
            can_teach = can_teach or not student
            rights = set(map(str, ClassMembership.objects.filter(
                classroom__organization=org, user=request.user, status='active',
                role='student' if student else 'teacher').values_list('classroom_id', flat=True)))
            subjects = subjects_for(org)
            names = {str(m.user_id): m.user.display_name or m.user.username for m in staff(org)}
            for plan in AcademicPlan.objects.filter(section__grade__institution=org):
                for i in range(7):
                    day = start + timedelta(days=i)
                    for slot, (at, end) in enumerate(periods(org)):
                        entry = slot_data(plan, subjects, day, slot)
                        if not entry:
                            continue
                        sub = subjects.get(entry['subject'])
                        if not sub or sub.section_id != plan.pk or sub.classroom.operational_status != 'active':
                            continue
                        if student and entry['subject'] not in rights:
                            continue
                        if not student and (str(request.user.pk) not in entry['teachers'] or (
                                entry['subject'] not in rights and f'{day}:{slot}' not in plan.changes
                                and not isinstance(plan.week.get(f'{day.weekday()}:{slot}'), dict))):
                            continue
                        results.append(dict(date=day, start=at, end=end, room=sub.section.room,
                            school=org.name, name=sub.classroom.name, cancel=entry['cancel'],
                            teachers=[names[t] for t in entry['teachers'] if t in names]))
        return Response({'can_teach': can_teach, 'start': start, 'lessons': sorted(results, key=lambda r: (r['date'], r['start']))})


class ScheduledMaterial(PrivateClassroomResponseMixin, APIView):
    """Attach one owned file for presentation without opening the class roster."""
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, class_id, asset_id):
        from classroom_access.section_shifts import cover_classes
        from operations.models import Institution
        from .access import institution_member_allowed
        from .models import Classroom, Resource, ResourceAsset

        classroom = get_object_or_404(Classroom.objects.select_for_update(),
                                      pk=class_id, organization__isnull=False, operational_status='active')
        org = get_object_or_404(Institution.objects.select_for_update(), pk=classroom.organization_id, active=True)
        if (not institution_member_allowed(classroom, request.user, 'teacher')
                or not cover_classes(request.user, clock().date(), org).filter(pk=class_id).exists()):
            return Response({'detail': 'This class is no longer on your schedule today.'}, status=403)
        asset = get_object_or_404(ResourceAsset.objects.select_for_update(), pk=asset_id, uploaded_by=request.user)
        existing = classroom.resources.filter(asset=asset).first()
        if existing:
            if existing.uploaded_by_id != request.user.pk or existing.visibility == Resource.Visibility.TEACHER_PRIVATE:
                return Response({'detail': 'This file already has a restricted class attachment.'}, status=409)
            return Response({'ready': True})
        Resource.objects.create(classroom=classroom, uploaded_by=request.user, asset=asset,
                                kind=asset.kind, name=asset.original_name, visibility=Resource.Visibility.PRESENT_ONLY)
        return Response({'ready': True}, status=201)
