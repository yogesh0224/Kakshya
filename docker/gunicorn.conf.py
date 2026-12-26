"""Django owns the explicit trusted proxy policy."""
secure_scheme_headers = {}
forwarded_allow_ips = ""
accesslog = None
errorlog = "-"

# Restrict file creation and HTTP header resource consumption.
umask = 0o077
limit_request_line = 4094
limit_request_fields = 100
limit_request_field_size = 8190
