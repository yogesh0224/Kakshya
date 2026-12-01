"""Pure local diagnostic gate helpers; never connect or approve a release."""
import ipaddress

INSTITUTION_FINDINGS = (
    "active_institutions_without_owner",
    "active_institutions_with_multiple_owners",
    "recorded_teacher_seat_overages",
    "active_teacher_assignments_without_matching_institution_role",
    "active_student_assignments_without_matching_institution_role",
    "approved_requests_without_institution",
    "approved_requests_without_active_requester_owner_role",
    "current_status_subscriptions_past_end_date",
)


def local_postgres_config(config, environ):
    # Deliberately reject socket paths, multiple hosts and service/hostaddr
    # overrides. A loopback SSH tunnel is still possible: owner must confirm
    # the actual target separately, before running the command.
    if config.get("ENGINE") != "django.db.backends.postgresql" or config.get("OPTIONS"):
        return False
    if any(environ.get(key) for key in ("PGHOSTADDR", "PGSERVICE", "PGSERVICEFILE", "PGOPTIONS")):
        return False
    host = config.get("HOST")
    if not isinstance(host, str):
        return False
    if host == "localhost":
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def institution_status(report):
    if not isinstance(report, dict):
        return "INCOMPLETE"
    values = [report.get(key) for key in ("institutions", *INSTITUTION_FINDINGS)]
    if any(type(value) is not int or value < 0 for value in values):
        return "INCOMPLETE"
    if any(values[1:]):
        return "REVIEW"
    return "NO_FINDINGS" if values[0] else "INCOMPLETE"


def diagnostic_status(checks):
    expected = {"configuration": "PASS", "schema": "PASS",
                "teaching": "NO_FINDINGS", "institution": "NO_FINDINGS"}
    return "LOCAL_DIAGNOSTICS_PASS" if checks == expected else "HOLD"
