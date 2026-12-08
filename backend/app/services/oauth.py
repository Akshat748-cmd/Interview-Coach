"""OIDC SSO provider configuration using Authlib (Google & LinkedIn)."""

from __future__ import annotations

from authlib.integrations.starlette_client import OAuth, StarletteOAuth2App

from app.core.config import Settings

PROVIDERS = ("google", "linkedin")


def enabled_providers(settings: Settings) -> dict[str, bool]:
    return {
        "google": bool(settings.google_client_id and settings.google_client_secret),
        "linkedin": bool(settings.linkedin_client_id and settings.linkedin_client_secret),
    }


def get_oauth_client(provider: str, settings: Settings) -> StarletteOAuth2App | None:
    if provider not in PROVIDERS:
        return None
    oauth = OAuth()
    if provider == "google" and settings.google_client_id and settings.google_client_secret:
        oauth.register(
            name="google",
            client_id=settings.google_client_id,
            client_secret=settings.google_client_secret,
            server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
            client_kwargs={
                "scope": "openid email profile",
                "code_challenge_method": "S256",
            },
        )
        return oauth.create_client("google")

    if provider == "linkedin" and settings.linkedin_client_id and settings.linkedin_client_secret:
        oauth.register(
            name="linkedin",
            client_id=settings.linkedin_client_id,
            client_secret=settings.linkedin_client_secret,
            server_metadata_url="https://www.linkedin.com/oauth/.well-known/openid-configuration",
            client_kwargs={
                "scope": "openid profile email",
                "code_challenge_method": "S256",
            },
        )
        return oauth.create_client("linkedin")

    return None


def callback_url(provider: str, settings: Settings) -> str:
    base = settings.oauth_redirect_base.rstrip("/")
    return f"{base}{settings.api_prefix}/auth/{provider}/callback"
