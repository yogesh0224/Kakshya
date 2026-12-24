"""Account recovery follows the same revocation generation as login sessions."""
from django.contrib.auth.tokens import PasswordResetTokenGenerator


class RevocablePasswordResetTokenGenerator(PasswordResetTokenGenerator):
    def _make_hash_value(self, user, timestamp):
        base = super()._make_hash_value(user, timestamp)
        # Preserve pre-update links for users whose credentials have not
        # been administratively revoked.
        return base + (f":{user.account_credential_epoch}" if user.account_credential_epoch else "")


password_reset_tokens = RevocablePasswordResetTokenGenerator()
