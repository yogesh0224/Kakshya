"""No Django, database, Redis server or network required."""
import unittest
from unittest.mock import Mock

from backend.classroom_access.attempt_budget import (
    BudgetUnavailable, REDIS_RESERVE, reserve_local, reserve_redis,
)


class AttemptBudgetTests(unittest.TestCase):
    def test_redis_one_atomic_call_with_existing_key_and_expiry(self):
        client = Mock()
        client.eval.return_value = 4
        self.assertEqual(reserve_redis(client, ":1:board-pin-probe", 900), 4)
        client.eval.assert_called_once_with(REDIS_RESERVE, 1, ":1:board-pin-probe", 900)

    def test_redis_unconfirmed_result_never_grants_attempt(self):
        for value in (-1, 0, None, True, "1", 1.0):
            client = Mock()
            client.eval.return_value = value
            with self.assertRaises(BudgetUnavailable):
                reserve_redis(client, "synthetic", 900)
            client.eval.assert_called_once()

    def test_redis_timeout_is_not_retried_by_helper(self):
        client = Mock()
        client.eval.side_effect = TimeoutError("synthetic")
        with self.assertRaises(TimeoutError):
            reserve_redis(client, "synthetic", 900)
        client.eval.assert_called_once()

    def test_local_first_and_existing_counter(self):
        cache = Mock()
        cache.add.return_value = True
        self.assertEqual(reserve_local(cache, "synthetic", 900), 1)
        cache.incr.assert_not_called()
        cache.add.return_value = False
        cache.incr.return_value = 6
        self.assertEqual(reserve_local(cache, "synthetic", 900), 6)
        cache.set.assert_not_called()

    def test_local_expiry_race_does_not_reset_other_worker_counter(self):
        cache = Mock()
        cache.add.side_effect = [False, False]
        cache.incr.side_effect = [ValueError("expired"), 5]
        self.assertEqual(reserve_local(cache, "synthetic", 900), 5)
        cache.set.assert_not_called()
        self.assertEqual(cache.add.call_count, 2)

    def test_local_repeated_expiry_fails_closed(self):
        cache = Mock()
        cache.add.return_value = False
        cache.incr.side_effect = ValueError("expired")
        with self.assertRaises(BudgetUnavailable):
            reserve_local(cache, "synthetic", 900)
        self.assertEqual(cache.add.call_count, 3)
        cache.set.assert_not_called()

    def test_invalid_expiry_and_counter_fail_before_grant(self):
        cache = Mock()
        for seconds in (0, -1, True, "900"):
            with self.assertRaises(BudgetUnavailable):
                reserve_local(cache, "synthetic", seconds)
        cache.add.assert_not_called()
        cache.add.return_value = False
        cache.incr.return_value = -1
        with self.assertRaises(BudgetUnavailable):
            reserve_local(cache, "synthetic", 900)
