"""Private personal routines, independent of the institutional timetable."""
from django.core.exceptions import PermissionDenied
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.views import APIView
from authenticate.access import has_teaching_entitlement
from classrooms.models import Classroom
from .lobby_views import no_store_response
from .models import PersonalTeachingSlot
from .teaching_services import nepal_day


def personal_classes(teacher):
    return Classroom.objects.filter(
        organization__isnull=True, operational_status="active",
        memberships__user=teacher, memberships__role="teacher", memberships__status="active",
    ).order_by("name", "id")


class SlotSerializer(serializers.ModelSerializer):
    class Meta:
        model = PersonalTeachingSlot
        fields = ["id", "classroom", "date", "weekday", "starts_at", "ends_at", "location"]

    def validate(self, attrs):
        if not personal_classes(self.context["teacher"]).filter(pk=attrs["classroom"].pk).exists():
            raise serializers.ValidationError("Choose one of your active personal classes.")
        day, weekday = attrs.get("date"), attrs.get("weekday")
        if (day is None) == (weekday is None) or (weekday is not None and not 0 <= weekday <= 6):
            raise serializers.ValidationError("Choose a single date or a weekday.")
        if attrs["ends_at"] <= attrs["starts_at"]:
            raise serializers.ValidationError("End time must be later than start time.")
        return attrs


class PersonalRoutineView(APIView):
    permission_classes = [IsAuthenticated]
    http_method_names = ["get", "post", "options"]

    def scope(self, request):
        if not has_teaching_entitlement(request.user) or not request.user.is_active:
            raise PermissionDenied
        return PersonalTeachingSlot.objects.filter(teacher=request.user)

    def get(self, request):
        slots = self.scope(request)
        classes = personal_classes(request.user)
        return no_store_response({
            "today": nepal_day(),
            "classes": list(classes.values("id", "name", "institution")),
            "slots": SlotSerializer(slots.filter(classroom__in=classes), many=True).data,
        })

    def save(self, request, slot=None):
        serializer = SlotSerializer(slot, data=request.data, context={"teacher": request.user})
        serializer.is_valid(raise_exception=True)
        serializer.save(teacher=request.user)
        return no_store_response(serializer.data, 200 if slot else 201)

    def post(self, request):
        self.scope(request)
        return self.save(request)


class PersonalRoutineDetailView(PersonalRoutineView):
    http_method_names = ["put", "delete", "options"]

    def put(self, request, slot_id):
        return self.save(request, get_object_or_404(self.scope(request), pk=slot_id))

    def delete(self, request, slot_id):
        get_object_or_404(self.scope(request), pk=slot_id).delete()
        return no_store_response({"deleted": True})
