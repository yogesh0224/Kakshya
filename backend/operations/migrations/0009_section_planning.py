import uuid
from django.db import migrations, models


def uid():
    return models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False, serialize=False)


class Migration(migrations.Migration):
    dependencies = [('operations', '0008_academics')]
    operations = [
        migrations.AddField('institution', 'teacher_absences', models.JSONField(default=dict, blank=True)),
        migrations.AddField('academicsubject', 'lead', models.ForeignKey(
            'operations.institutionmembership', null=True, blank=True, on_delete=models.SET_NULL, related_name='lead_subjects')),
        migrations.AddField('academicsubject', 'managed_link', models.OneToOneField(
            'classrooms.classmembership', null=True, blank=True, on_delete=models.SET_NULL, related_name='lead_assignment')),
        migrations.CreateModel('SectionEnrollment', [
            ('id', uid()),
            ('section', models.ForeignKey('operations.academicsection', on_delete=models.CASCADE, related_name='enrollments')),
            ('member', models.ForeignKey('operations.institutionmembership', on_delete=models.CASCADE, related_name='enrollments')),
            ('electives', models.ManyToManyField('operations.academicsubject', blank=True)),
            ('grants', models.ManyToManyField('classrooms.classmembership', blank=True, related_name='section_grants')),
        ], options={'constraints': [models.UniqueConstraint(fields=['section','member'], name='one_section_enrollment')]}),
        migrations.CreateModel('AcademicPlan', [
            ('section', models.OneToOneField('operations.academicsection', primary_key=True, serialize=False, on_delete=models.CASCADE, related_name='plan')),
            ('week', models.JSONField(default=dict)), ('draft', models.JSONField(null=True, blank=True)),
            ('changes', models.JSONField(default=dict)), ('starts', models.DateField(null=True, blank=True)),
        ]),
        migrations.CreateModel('AcademicNotice', [
            ('id', uid()),
            ('institution', models.ForeignKey('operations.institution', on_delete=models.CASCADE)),
            ('recipients', models.ManyToManyField('operations.institutionmembership')),
            ('subject', models.ForeignKey('operations.academicsubject', null=True, on_delete=models.CASCADE)),
            ('title', models.CharField(max_length=180)), ('detail', models.TextField()),
            ('created_at', models.DateTimeField(auto_now_add=True)),
        ]),
        migrations.CreateModel('SectionOpening', [
            ('shift_id', models.UUIDField(primary_key=True, serialize=False)),
            ('section', models.ForeignKey('operations.academicsection', on_delete=models.PROTECT)),
            ('classroom', models.ForeignKey('classrooms.classroom', on_delete=models.PROTECT)),
            ('day', models.DateField()), ('slot', models.PositiveSmallIntegerField()),
            ('teachers', models.ManyToManyField('operations.institutionmembership')),
        ]),
    ]
