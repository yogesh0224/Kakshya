"""Django email backend for Resend's HTTPS API.

Railway Hobby blocks outbound SMTP, so production uses Resend over HTTPS.
The backend keeps Django's existing send_mail calls unchanged.
"""

import json
import urllib.error
import urllib.request

from django.conf import settings
from django.core.mail.backends.base import BaseEmailBackend


class ResendEmailBackend(BaseEmailBackend):
    api_url = "https://api.resend.com/emails"

    def send_messages(self, email_messages):
        if not email_messages:
            return 0

        api_key = getattr(settings, "RESEND_API_KEY", "").strip()
        if not api_key:
            error = RuntimeError("RESEND_API_KEY is required for Resend email delivery.")
            if self.fail_silently:
                return 0
            raise error

        sent = 0
        for message in email_messages:
            if self._send_message(message, api_key):
                sent += 1
        return sent

    def _send_message(self, message, api_key):
        payload = {
            "from": message.from_email,
            "to": list(message.to),
            "subject": message.subject,
            "text": message.body or "",
        }
        for body, mimetype in getattr(message, "alternatives", ()):
            if mimetype == "text/html":
                payload["html"] = body
                break

        reply_to = message.extra_headers.get("Reply-To")
        if reply_to:
            payload["reply_to"] = [reply_to]

        request = urllib.request.Request(
            self.api_url,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "User-Agent": "Kakshya/1.0",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(
                request,
                timeout=int(getattr(settings, "EMAIL_TIMEOUT", 15)),
            ) as response:
                status = response.status
                response.read()
        except Exception:
            if self.fail_silently:
                return False
            raise

        if status < 200 or status >= 300:
            error = RuntimeError(f"Resend returned HTTP {status}.")
            if self.fail_silently:
                return False
            raise error
        return True
