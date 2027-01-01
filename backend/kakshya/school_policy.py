import ipaddress

from django.core.exceptions import ImproperlyConfigured


def addresses(value):
    if not value.strip():
        return frozenset()
    try:
        result = set()
        for entry in value.split(","):
            ip = ipaddress.ip_address(entry.strip())
            ip = getattr(ip, "ipv4_mapped", None) or ip
            if not ip.is_global or ip.is_multicast or "%" in entry:
                raise ValueError
            result.add(str(ip))
        return frozenset(result)
    except ValueError:
        raise ImproperlyConfigured("Use individual public school IP addresses.") from None
