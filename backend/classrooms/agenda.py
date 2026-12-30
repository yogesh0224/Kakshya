from datetime import timedelta

from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import ClassMembership
from .planning import AcademicPlan, clock, slot_data, subjects_for, staff, TIMES, interval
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
        for member in request.user.institution_memberships.filter(
                active=True, institution__active=True, user__is_active=True).select_related('institution'):
            org = member.institution
            student = member.role == 'student'
            if not student and not staff(org).filter(pk=member.pk).exists():
                continue
            rights = set(map(str, ClassMembership.objects.filter(
                classroom__organization=org, user=request.user, status='active',
                role='student' if student else 'teacher').values_list('classroom_id', flat=True)))
            subjects = subjects_for(org)
            names = {str(m.user_id): m.user.display_name or m.user.username for m in staff(org)}
            for plan in AcademicPlan.objects.filter(section__grade__institution=org):
                for i in range(7):
                    day = start + timedelta(days=i)
                    for slot, at in enumerate(TIMES):
                        entry = slot_data(plan, subjects, day, slot)
                        if not entry:
                            continue
                        sub = subjects.get(entry['subject'])
                        if not sub or sub.section_id != plan.pk or sub.classroom.operational_status != 'active':
                            continue
                        if student and entry['subject'] not in rights:
                            continue
                        if not student and (str(request.user.pk) not in entry['teachers'] or (
                                entry['subject'] not in rights and f'{day}:{slot}' not in plan.changes)):
                            continue
                        results.append(dict(date=day, start=at, end=interval(day, slot)[1].strftime('%H:%M'),
                            school=org.name, name=sub.classroom.name, cancel=entry['cancel'],
                            teachers=[names[t] for t in entry['teachers'] if t in names]))
        return Response({'start': start, 'lessons': sorted(results, key=lambda r: (r['date'], r['start']))})
