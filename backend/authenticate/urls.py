from django.urls import path

from .google_oauth import GoogleStatusView, GoogleStartView, GoogleCallbackView
from .google_connections import (GoogleConnectionStatusView, GoogleLinkStartView, GoogleLinkCallbackView,
                                 GoogleLinkConfirmView, GoogleDisconnectView)

from .views import (
    ChangePasswordView,
    EmailVerificationConfirmView,
    EmailVerificationResendView,
    CsrfView,
    LoginView,
    LogoutView,
    MeView,
    PasswordResetConfirmView,
    PasswordResetRequestView,
    RegisterView,
    TeachingAccessView,
)


urlpatterns = [
    path("google/connection/", GoogleConnectionStatusView.as_view(), name="auth-google-connection"),
    path("google/link/start/", GoogleLinkStartView.as_view(), name="auth-google-link-start"),
    path("google/link/callback/", GoogleLinkCallbackView.as_view(), name="auth-google-link-callback"),
    path("google/link/confirm/", GoogleLinkConfirmView.as_view(), name="auth-google-link-confirm"),
    path("google/disconnect/", GoogleDisconnectView.as_view(), name="auth-google-disconnect"),
    path("google/status/", GoogleStatusView.as_view(), name="auth-google-status"),
    path("google/start/", GoogleStartView.as_view(), name="auth-google-start"),
    path("google/callback/", GoogleCallbackView.as_view(), name="auth-google-callback"),
    path("csrf/", CsrfView.as_view(), name="auth-csrf"),
    path("register/", RegisterView.as_view(), name="auth-register"),
    path("login/", LoginView.as_view(), name="auth-login"),
    path("verification/resend/", EmailVerificationResendView.as_view(), name="auth-verification-resend"),
    path("verification/confirm/", EmailVerificationConfirmView.as_view(), name="auth-verification-confirm"),
    path("logout/", LogoutView.as_view(), name="auth-logout"),
    path("me/", MeView.as_view(), name="auth-me"),
    path("change-password/", ChangePasswordView.as_view(), name="auth-change-password"),
    path("password-reset/", PasswordResetRequestView.as_view(), name="auth-password-reset"),
    path(
        "password-reset/confirm/",
        PasswordResetConfirmView.as_view(),
        name="auth-password-reset-confirm",
    ),
    path("teaching-access/", TeachingAccessView.as_view(), name="auth-teaching-access"),
]
