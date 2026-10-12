"""Regression: preserve PR #65 live-class records when upgrading to PR #66."""

from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase
from django.utils import timezone

from authenticate.models import User as CurrentUser


class LegacyLiveCommunicationUpgradeTests(TransactionTestCase):
    old_migration = [("teaching", "0003_live_classroom_communication")]
    new_migration = [("teaching", "0004_reconcile_live_class_communication")]

    def test_old_live_comments_and_participant_permissions_survive(self):
        executor = MigrationExecutor(connection)
        executor.migrate(self.old_migration)
        try:
            historical = executor.loader.project_state(self.old_migration).apps
            Classroom = historical.get_model("classrooms", "Classroom")
            TeachingSession = historical.get_model("teaching", "TeachingSession")
            OldParticipant = historical.get_model("teaching", "LiveParticipantState")
            OldComment = historical.get_model("teaching", "LiveComment")

            teacher = CurrentUser.objects.create_user(
                username="upgrade-teacher",
                email="upgrade@example.com",
                display_name="Migration Teacher",
                password="Correct-Horse-71!",
            )
            classroom = Classroom.objects.create(
                name="Upgrade test classroom",
                subject="Migration regression",
                created_by_id=teacher.pk,
            )
            session = TeachingSession.objects.create(
                classroom=classroom,
                started_by_id=teacher.pk,
                mode="online",
            )
            participant = OldParticipant.objects.create(
                session=session,
                user_id=teacher.pk,
                role="teacher",
                speaking_allowed=True,
                hand_raised=True,
            )
            when = timezone.now()
            comment = OldComment.objects.create(
                session=session,
                author_id=teacher.pk,
                resolved_by_id=teacher.pk,
                kind="question",
                body="Old question that should survive the migration.",
                resolved_at=when,
            )

            executor = MigrationExecutor(connection)
            executor.migrate(self.new_migration)
            upgraded = executor.loader.project_state(self.new_migration).apps
            Participant = upgraded.get_model("teaching", "LiveParticipant")
            Comment = upgraded.get_model("teaching", "LiveComment")

            migrated_person = Participant.objects.get(id=participant.id)
            self.assertEqual(migrated_person.user_id, teacher.pk)
            self.assertEqual(migrated_person.session_id, session.pk)
            self.assertEqual(migrated_person.role, "teacher")
            self.assertTrue(migrated_person.can_speak)
            self.assertTrue(migrated_person.hand_raised)
            self.assertIsNotNone(migrated_person.joined_at)

            migrated_comment = Comment.objects.get(id=comment.id)
            self.assertEqual(migrated_comment.body, comment.body)
            self.assertEqual(migrated_comment.author_id, teacher.pk)
            self.assertEqual(migrated_comment.resolved_by_id, teacher.pk)
            self.assertEqual(migrated_comment.answered_at, when)
        finally:
            # Reload applied migration state before restoring the schema.
            # The old executor's loader predates the reverse operation.
            MigrationExecutor(connection).migrate(self.new_migration)
