"""Read live JSON security events from stdin; aggregate console alerts only."""
from collections import deque
from datetime import datetime, timezone
import json
import sys
import time

SCHEMA = "kakshya.security.v1"
MAX_LINE_BYTES = 2048
WINDOW = 300
FUTURE_SKEW = 30
LIMITS = {
    "sign_in_rejections": 10,
    "board_rejections": 10,
    "upload_rejections": 5,
    "access_denials": 30,
    "throttled": 5,
    "server_errors": 5,
}
BOARD = frozenset({
    "room_pair", "board_connection", "board_claim", "board_approval",
    "activation_code", "class_activation", "room_renewal", "board",
    "independent_claim", "teacher_pin", "class_credential_issue",
})
ACTIONS = BOARD | frozenset({
    "login", "logout", "registration_request", "password_change",
    "reset_request", "reset_confirmation", "email_confirmation", "email_resend",
    "class_login", "class_logout", "room_logout", "room_revocation",
    "library_upload", "library_asset_change", "institution_membership",
    "institution_member_change", "class_assignment", "class_unassignment",
    "class_membership", "class_member_change", "managed_password_reset",
    "class_moderation", "account_session", "authentication", "institution",
    "administration", "classroom", "material", "api",
})
EVENT_FIELDS = frozenset({"schema", "time", "action", "outcome", "method", "status"})
METHODS = frozenset({"GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "OTHER"})


def bounded_lines(stream):
    """Discard entire oversized lines, never parse a trailing fragment."""
    while True:
        line = stream.readline(MAX_LINE_BYTES + 1)
        if not line:
            return
        if len(line) > MAX_LINE_BYTES:
            while line and not line.endswith(b"\n"):
                line = stream.readline(MAX_LINE_BYTES + 1)
            continue
        yield line


def category(record, *, now):
    if not isinstance(record, dict) or record.keys() != EVENT_FIELDS or record["schema"] != SCHEMA:
        return None
    status = record["status"]
    action, outcome, method, timestamp = (
        record["action"], record["outcome"], record["method"], record["time"]
    )
    if (
        type(status) is not int or not 100 <= status <= 599
        or not all(isinstance(value, str) for value in (action, outcome, method, timestamp))
        or method not in METHODS or action not in ACTIONS or len(timestamp) > 32
    ):
        return None
    try:
        observed = datetime.fromisoformat(timestamp)
        if observed.utcoffset() != timezone.utc.utcoffset(None):
            return None
        age = (now - observed).total_seconds()
    except (ValueError, TypeError, OverflowError):
        return None
    if not -FUTURE_SKEW <= age <= WINDOW:
        return None
    if outcome == "server_error" and 500 <= status <= 599:
        return "server_errors"
    if outcome == "throttled" and status == 429:
        return "throttled"
    if outcome == "denied" and status in (401, 403):
        pass
    elif outcome == "oversized" and status == 413:
        pass
    elif outcome == "rejected" and 400 <= status < 500 and status not in (401, 403, 413, 429):
        pass
    else:
        return None
    if action in {"login", "class_login"}:
        return "sign_in_rejections"
    if action in BOARD:
        return "board_rejections"
    if action == "library_upload":
        return "upload_rejections"
    return "access_denials" if outcome == "denied" else None


class AlertWindow:
    def __init__(self):
        self.recent = {key: deque(maxlen=limit) for key, limit in LIMITS.items()}
        self.last_alert = {}

    def observe(self, key, monotonic_now):
        if key not in self.recent:
            return False
        arrivals = self.recent[key]
        while arrivals and monotonic_now - arrivals[0] > WINDOW:
            arrivals.popleft()
        arrivals.append(monotonic_now)
        if len(arrivals) == LIMITS[key] and monotonic_now - self.last_alert.get(key, -WINDOW) >= WINDOW:
            self.last_alert[key] = monotonic_now
            return True
        return False


def main(stream=None, out=None, err=None):
    stream = stream if stream is not None else sys.stdin.buffer
    out = out if out is not None else sys.stdout
    err = err if err is not None else sys.stderr
    window = AlertWindow()
    print("Monitoring live Kakshya security events. Ctrl+C stops monitoring.", file=err, flush=True)
    for line in bounded_lines(stream):
        if not line.lstrip().startswith(b"{"):
            continue
        try:
            event = json.loads(line)
        except (ValueError, RecursionError):
            continue
        now = datetime.now(timezone.utc)
        key = category(event, now=now)
        if key is not None and window.observe(key, time.monotonic()):
            print(json.dumps({
                "time": now.isoformat(timespec="seconds"),
                "alert": key,
                "at_least": LIMITS[key],
                "window_seconds": WINDOW,
            }), file=out, flush=True)
    print("Log stream ended; monitoring is no longer active.", file=err, flush=True)
    return 2


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(0)
