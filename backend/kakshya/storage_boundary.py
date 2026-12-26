"""Reject overlap between local private storage and the public static tree."""
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured


def validate_private_media_path(media_root, static_root):
    media_path = Path(media_root).resolve()
    static_path = Path(static_root).resolve()
    if media_path.is_relative_to(static_path) or static_path.is_relative_to(media_path):
        raise ImproperlyConfigured("Private media and static directories must be separate.")
