"""Fixed-window attempt counters, independent of Django and database state."""

# Redis serializes the whole script. Reuse Django's existing integer key and
# preserve its window. Repair a legacy counter without expiry without resetting
# its count. Invalid values are never converted into a fresh allowance.
REDIS_RESERVE = """
local value = redis.call('GET', KEYS[1])
if not value then
    redis.call('SET', KEYS[1], 1, 'EX', ARGV[1])
    return 1
end
if not string.match(value, '^[1-9][0-9]*$') then
    return -1
end
local count = redis.call('INCR', KEYS[1])
if redis.call('PTTL', KEYS[1]) == -1 then
    redis.call('EXPIRE', KEYS[1], ARGV[1])
end
return count
"""


class BudgetUnavailable(Exception):
    """No confirmed reservation; the protected action must not run."""


def _positive_integer(value):
    if type(value) is not int or value < 1:
        raise BudgetUnavailable("Invalid counter result.")
    return value


def reserve_redis(client, key, seconds):
    _positive_integer(seconds)
    # A failed/timed-out script must not be retried by this helper: the server
    # might already have consumed an attempt. Fail closed on uncertain results.
    return _positive_integer(client.eval(REDIS_RESERVE, 1, key, seconds))


def reserve_local(cache, key, seconds):
    _positive_integer(seconds)
    # Only for LocMemCache; add and incr each hold its process-local lock.
    # A key may expire between calls. Never overwrite another request's count.
    for _ in range(3):
        if cache.add(key, 1, timeout=seconds):
            return 1
        try:
            count = cache.incr(key)
        except ValueError:
            continue
        return _positive_integer(count)
    raise BudgetUnavailable("Counter changed during reservation.")
