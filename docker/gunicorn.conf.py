"""Django owns the explicit trusted proxy policy."""
secure_scheme_headers = {}
forwarded_allow_ips = ""
accesslog = None
errorlog = "-"

# Apply restrictive permissions even when the worker initializes its own umask.
umask = 0o077
limit_request_line = 4094
limit_request_fields = 100
limit_request_field_size = 8190

# No management socket is needed on the read-only production filesystem.
control_socket_disable = True
