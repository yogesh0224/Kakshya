from django.urls import path

from .views import ChangePasswordView, CsrfView, LoginView, LogoutView, MeView, RegisterView, TeachingAccessView


urlpatterns = [
    path("csrf/", CsrfView.as_view(), name="auth-csrf"),
    path("register/", RegisterView.as_view(), name="auth-register"),
    path("login/", LoginView.as_view(), name="auth-login"),
    path("logout/", LogoutView.as_view(), name="auth-logout"),
    path("me/", MeView.as_view(), name="auth-me"),
    path("change-password/", ChangePasswordView.as_view(), name="auth-change-password"),
    path("teaching-access/", TeachingAccessView.as_view(), name="auth-teaching-access"),
]
