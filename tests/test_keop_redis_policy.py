"""Standalone URL policy checks; no Django or Redis imports needed."""
import unittest
from backend.kakshya.redis_policy import supported_redis_url


class RedisPolicyTests(unittest.TestCase):
    def test_single_plain_and_tls_urls(self):
        for url in ("redis://localhost:6379/0", "rediss://user:p%40%3B%2C@cache.example/1",
                    "redis://[::1]:6379", "redis://cache.example"):
            self.assertTrue(supported_redis_url(url))

    def test_url_options_cannot_override_policy(self):
        for url in ("redis://localhost?socket_timeout=999",
                    "redis://localhost?retry_on_timeout=True",
                    "rediss://localhost?ssl_cert_reqs=none",
                    "redis://localhost?", "redis://localhost#fragment",
                    "redis://localhost/0;redis://other/0",
                    "redis://localhost/0,redis://other/0"):
            self.assertFalse(supported_redis_url(url))

    def test_invalid_endpoint_is_rejected(self):
        for url in (None, [], "", "unix:///tmp/socket", "redis:///0",
                    "redis://localhost:0", "redis://localhost:99999",
                    "redis://localhost/not-a-db", "redis://localhost/0\n",
                    "redis://%6cocalhost", "redis://localhost\\evil"):
            self.assertFalse(supported_redis_url(url))
