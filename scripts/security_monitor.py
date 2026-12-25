"""Read live, unprefixed Docker logs from stdin. No external dependencies."""
from collections import deque
from datetime import datetime, timezone
import json
import sys
import time


WINDOW = 300
LIMITS = {
    "sign_in_rejections": 10,
    "board_rejections": 10,
    "upload_rejections": 5,
    "access_denials": 30,
    "throttled": 5,
    "server_errors": 5,
}


def category(record):
    if not isinstance(record, dict) or record.get("schema") != "kakshya.security.v1":
        return None
    outcome = record.get("outcome")
    action = record.get("action")
    if outcome == "server_error":
        return "server_errors"
    if outcome == "throttled":
        return "throttled"
    if outcome not in ("denied", "rejected", "oversized"):
        return None
    if action in ("login", "class_login"):
        return "sign_in_rejections"
    if action in ("room_pair", "board_claim", "board_approval", "activation_code",
                  "class_activation", "room_renewal", "board"):
        return "board_rejections"
    if action == "library_upload":
        return "upload_rejections"
    if outcome == "denied":
        return "access_denials"
    return None


def main():
    recent = {key: deque(maxlen=limit) for key, limit in LIMITS.items()}
    last_alert = {}
    print("Monitoring live Kakshya security events. Press Ctrl+C to stop.", flush=True)
    for line in sys.stdin.buffer:
        if len(line) > 2048 or not line.lstrip().startswith(b"{"):
            continue
        try:
            key = category(json.loads(line))
        except (ValueError, RecursionError):
            continue
        if key is None:
            continue
        now = time.monotonic()
        arrivals = recent[key]
        arrivals.append(now)
        if (len(arrivals) == LIMITS[key] and now - arrivals[0] <= WINDOW
                and now - last_alert.get(key, -WINDOW) >= WINDOW):
            last_alert[key] = now
            print(json.dumps({
                "time": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "alert": key, "at_least": LIMITS[key], "window_seconds": WINDOW,
            }), flush=True)
    print("Log stream ended. Monitoring stopped.", file=sys.stderr)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
