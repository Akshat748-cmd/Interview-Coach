"""Google & LinkedIn OIDC SSO tests (all external HTTP mocked via respx)."""

import time
from urllib.parse import parse_qs, urlparse

import pytest
import respx
from cryptography.hazmat.primitives.asymmetric import rsa
from httpx import Response
from joserfc import jwt
from joserfc.jwk import RSAKey
from sqlalchemy import select, update

from app.core.config import get_settings
from app.db import base as db
from app.db.models import AuditLog, Consent, OAuthAccount, User
from tests.conftest import PASSWORD, register_and_login


def _make_rsa_jwk(kid: str = "test-kid-1"):
    priv = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwk = RSAKey.import_key(priv, {"kid": kid, "use": "sig", "alg": "RS256"})
    pub_dict = jwk.as_dict(private=False)
    return priv, jwk, {"keys": [pub_dict]}


def _sign_id_token(
    jwk,
    *,
    iss: str,
    aud: str,
    sub: str,
    email: str,
    email_verified: bool,
    nonce: str,
    name: str = "Priya Sharma",
    exp_offset: int = 600,
):
    now = int(time.time())
    header = {"alg": "RS256", "kid": jwk.kid}
    payload = {
        "iss": iss,
        "aud": aud,
        "sub": sub,
        "email": email,
        "email_verified": email_verified,
        "name": name,
        "nonce": nonce,
        "iat": now,
        "exp": now + exp_offset,
    }
    return jwt.encode(header, payload, jwk)


@pytest.fixture
def sso_env(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "google-client-id")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "google-client-secret")
    monkeypatch.setenv("LINKEDIN_CLIENT_ID", "linkedin-client-id")
    monkeypatch.setenv("LINKEDIN_CLIENT_SECRET", "linkedin-client-secret")
    monkeypatch.setenv("OAUTH_REDIRECT_BASE", "http://test")
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def _mock_provider(router: respx.MockRouter, provider: str, jwks: dict, id_token: str):
    if provider == "google":
        disc_url = "https://accounts.google.com/.well-known/openid-configuration"
        issuer = "https://accounts.google.com"
        auth_ep = "https://accounts.google.com/o/oauth2/v2/auth"
        token_ep = "https://oauth2.googleapis.com/token"
        jwks_ep = "https://www.googleapis.com/oauth2/v3/certs"
    else:
        disc_url = "https://www.linkedin.com/oauth/.well-known/openid-configuration"
        issuer = "https://www.linkedin.com/oauth"
        auth_ep = "https://www.linkedin.com/oauth/v2/authorization"
        token_ep = "https://www.linkedin.com/oauth/v2/accessToken"
        jwks_ep = "https://www.linkedin.com/oauth/openid/jwks"

    router.get(disc_url).mock(
        return_value=Response(
            200,
            json={
                "issuer": issuer,
                "authorization_endpoint": auth_ep,
                "token_endpoint": token_ep,
                "jwks_uri": jwks_ep,
                "id_token_signing_alg_values_supported": ["RS256"],
            },
        )
    )
    router.post(token_ep).mock(
        return_value=Response(
            200,
            json={
                "access_token": "provider-access-token",
                "token_type": "Bearer",
                "expires_in": 3600,
                "id_token": id_token,
            },
        )
    )
    router.get(jwks_ep).mock(return_value=Response(200, json=jwks))
    return issuer


async def test_providers_disabled_when_keys_missing(api):
    r = await api.get("/auth/providers")
    assert r.status_code == 200
    assert r.json() == {"google": False, "linkedin": False}

    for provider in ("google", "linkedin"):
        s = await api.get(f"/auth/{provider}/start", follow_redirects=False)
        assert s.status_code == 404
        assert s.json()["error"]["code"] == "feature_disabled"


async def test_providers_enabled_when_keys_set(app, api, sso_env):
    r = await api.get("/auth/providers")
    assert r.status_code == 200
    assert r.json() == {"google": True, "linkedin": True}


@pytest.mark.parametrize("provider", ["google", "linkedin"])
async def test_start_redirects_with_state_nonce_and_pkce(api, sso_env, provider):
    _, _jwk, jwks = _make_rsa_jwk()
    with respx.mock(assert_all_called=False) as router:
        _mock_provider(router, provider, jwks, id_token="unused")
        r = await api.get(f"/auth/{provider}/start", follow_redirects=False)

    assert r.status_code == 302
    loc = r.headers["location"]
    qs = parse_qs(urlparse(loc).query)
    assert qs["state"][0]
    assert qs["nonce"][0]
    assert qs["code_challenge"][0]
    assert qs["code_challenge_method"][0] == "S256"
    assert "oauth_state" in r.cookies


async def test_callback_rejects_missing_or_wrong_state(api, sso_env):
    _, _jwk, jwks = _make_rsa_jwk()
    with respx.mock(assert_all_called=False) as router:
        _mock_provider(router, "google", jwks, id_token="unused")
        start = await api.get("/auth/google/start", follow_redirects=False)
        assert start.status_code == 302

        bad = await api.get("/auth/google/callback?code=abc&state=wrong-state", follow_redirects=False)
        assert bad.status_code == 400

        api.cookies.clear()
        missing = await api.get("/auth/google/callback?code=abc&state=nope", follow_redirects=False)
        assert missing.status_code == 400


@pytest.mark.parametrize(
    "case",
    ["expired", "wrong_aud", "wrong_nonce"],
)
async def test_callback_rejects_invalid_id_token(api, sso_env, case):
    _, jwk, jwks = _make_rsa_jwk()
    with respx.mock(assert_all_mocked=False) as router:
        _mock_provider(router, "google", jwks, id_token="placeholder")
        start = await api.get("/auth/google/start", follow_redirects=False)
        qs = parse_qs(urlparse(start.headers["location"]).query)
        state = qs["state"][0]
        nonce = qs["nonce"][0]

        id_tok = _sign_id_token(
            jwk,
            iss="https://accounts.google.com",
            aud="other-client" if case == "wrong_aud" else "google-client-id",
            sub="g-sub-1",
            email="priya@example.com",
            email_verified=True,
            nonce="wrong-nonce" if case == "wrong_nonce" else nonce,
            exp_offset=-600 if case == "expired" else 600,
        )
        _mock_provider(router, "google", jwks, id_token=id_tok)

        cb = await api.get(
            f"/auth/google/callback?code=auth-code-1&state={state}",
            follow_redirects=False,
        )
        assert cb.status_code == 400


async def test_sso_rule_d_new_user_requires_consent_and_blocks_interview_until_accepted(
    app, api, sso_env, java_jd
):
    _, jwk, jwks = _make_rsa_jwk()
    with respx.mock(assert_all_mocked=False) as router:
        _mock_provider(router, "google", jwks, id_token="placeholder")
        start = await api.get("/auth/google/start", follow_redirects=False)
        qs = parse_qs(urlparse(start.headers["location"]).query)
        state, nonce = qs["state"][0], qs["nonce"][0]

        id_tok = _sign_id_token(
            jwk,
            iss="https://accounts.google.com",
            aud="google-client-id",
            sub="g-new-1",
            email="sso-new@example.com",
            email_verified=True,
            nonce=nonce,
            name="Aarav Mehta",
        )
        _mock_provider(router, "google", jwks, id_token=id_tok)

        cb = await api.get(f"/auth/google/callback?code=c1&state={state}", follow_redirects=False)
        assert cb.status_code == 302
        assert cb.headers["location"].endswith("/welcome/consent")
        assert "refresh_token" in cb.cookies

    # Exchange refresh cookie for access token (never in URL)
    ref = await api.post("/auth/refresh")
    assert ref.status_code == 200
    token = ref.json()["access_token"]
    assert ref.json()["user"]["email_verified"] is True
    assert ref.json()["user"]["profile"]["name"] == "Aarav Mehta"
    assert ref.json()["user"]["terms_accepted"] is False

    headers = {"Authorization": f"Bearer {token}"}
    # Interview endpoints must return 403 consent_required until terms accepted
    sess_res = await api.post("/sessions", json={"jd_text": java_jd}, headers=headers)
    assert sess_res.status_code == 403
    assert sess_res.json()["error"]["code"] == "consent_required"

    # Accept terms via /me/consents
    bad_c = await api.post(
        "/me/consents",
        json={"accept_terms": False, "consent_recording": True},
        headers=headers,
    )
    assert bad_c.status_code == 422

    ok_c = await api.post(
        "/me/consents",
        json={"accept_terms": True, "consent_recording": True},
        headers=headers,
    )
    assert ok_c.status_code == 200

    # Now interview endpoints succeed
    sess_ok = await api.post("/sessions", json={"jd_text": java_jd}, headers=headers)
    assert sess_ok.status_code == 201

    async with db.sessionmaker()() as s:
        actions = set((await s.execute(select(AuditLog.action))).scalars())
        assert "sso_signup" in actions
        consents = (await s.execute(select(Consent))).scalars().all()
        assert any(c.type == "terms" and c.granted for c in consents)


async def test_sso_rule_a_existing_oauth_account_logs_in(app, api, sso_env):
    _, jwk, jwks = _make_rsa_jwk()
    with respx.mock(assert_all_mocked=False) as router:
        _mock_provider(router, "linkedin", jwks, id_token="placeholder")
        # First login creates user + oauth_account
        s1 = await api.get("/auth/linkedin/start", follow_redirects=False)
        q1 = parse_qs(urlparse(s1.headers["location"]).query)
        t1 = _sign_id_token(
            jwk,
            iss="https://www.linkedin.com/oauth",
            aud="linkedin-client-id",
            sub="li-sub-42",
            email="li@example.com",
            email_verified=True,
            nonce=q1["nonce"][0],
            name="Neha",
        )
        _mock_provider(router, "linkedin", jwks, id_token=t1)
        await api.get(f"/auth/linkedin/callback?code=c1&state={q1['state'][0]}", follow_redirects=False)

        # User accepts terms via /me/consents
        ref = await api.post("/auth/refresh")
        assert ref.status_code == 200
        tok = ref.json()["access_token"]
        cons = await api.post(
            "/me/consents",
            json={"accept_terms": True, "consent_recording": True},
            headers={"Authorization": f"Bearer {tok}"},
        )
        assert cons.status_code == 200

        # Second login hits existing oauth_accounts row -> /auth/callback
        s2 = await api.get("/auth/linkedin/start", follow_redirects=False)
        q2 = parse_qs(urlparse(s2.headers["location"]).query)
        t2 = _sign_id_token(
            jwk,
            iss="https://www.linkedin.com/oauth",
            aud="linkedin-client-id",
            sub="li-sub-42",
            email="li@example.com",
            email_verified=True,
            nonce=q2["nonce"][0],
            name="Neha",
        )
        _mock_provider(router, "linkedin", jwks, id_token=t2)
        cb2 = await api.get(f"/auth/linkedin/callback?code=c2&state={q2['state'][0]}", follow_redirects=False)
        assert cb2.status_code == 302
        assert cb2.headers["location"].endswith("/auth/callback")
        assert "refresh_token" in cb2.cookies

    async with db.sessionmaker()() as s:
        actions = (await s.execute(select(AuditLog.action))).scalars().all()
        assert "sso_login" in actions


async def test_sso_rule_b_verified_existing_email_links_and_logs_in(app, api, sso_env):
    c = await register_and_login(app, "existing@example.com", PASSWORD)
    await c.aclose()

    _, jwk, jwks = _make_rsa_jwk()
    with respx.mock(assert_all_mocked=False) as router:
        _mock_provider(router, "google", jwks, id_token="placeholder")
        start = await api.get("/auth/google/start", follow_redirects=False)
        qs = parse_qs(urlparse(start.headers["location"]).query)
        tok = _sign_id_token(
            jwk,
            iss="https://accounts.google.com",
            aud="google-client-id",
            sub="g-link-99",
            email="existing@example.com",
            email_verified=True,
            nonce=qs["nonce"][0],
        )
        _mock_provider(router, "google", jwks, id_token=tok)
        cb = await api.get(f"/auth/google/callback?code=c1&state={qs['state'][0]}", follow_redirects=False)
        assert cb.status_code == 302
        assert cb.headers["location"].endswith("/auth/callback")
        assert "refresh_token" in cb.cookies

    async with db.sessionmaker()() as s:
        row = (
            await s.execute(select(OAuthAccount).where(OAuthAccount.provider_user_id == "g-link-99"))
        ).scalar_one_or_none()
        assert row is not None
        actions = set((await s.execute(select(AuditLog.action))).scalars())
        assert "sso_account_linked" in actions


async def test_sso_rule_c_unverified_email_does_not_auto_link(app, api, sso_env):
    c = await register_and_login(app, "unverified@example.com", PASSWORD)
    await c.aclose()

    _, jwk, jwks = _make_rsa_jwk()
    with respx.mock(assert_all_mocked=False) as router:
        _mock_provider(router, "google", jwks, id_token="placeholder")
        start = await api.get("/auth/google/start", follow_redirects=False)
        qs = parse_qs(urlparse(start.headers["location"]).query)
        tok = _sign_id_token(
            jwk,
            iss="https://accounts.google.com",
            aud="google-client-id",
            sub="g-unv-1",
            email="unverified@example.com",
            email_verified=False,
            nonce=qs["nonce"][0],
        )
        _mock_provider(router, "google", jwks, id_token=tok)
        cb = await api.get(f"/auth/google/callback?code=c1&state={qs['state'][0]}", follow_redirects=False)
        assert cb.status_code == 302
        assert "error=email_unverified_at_provider" in cb.headers["location"]
        assert "refresh_token" not in cb.cookies

    async with db.sessionmaker()() as s:
        row = (
            await s.execute(select(OAuthAccount).where(OAuthAccount.provider_user_id == "g-unv-1"))
        ).scalar_one_or_none()
        assert row is None


async def test_sso_rule_e_blocked_user_cannot_login(app, api, sso_env):
    c = await register_and_login(app, "blocked-sso@example.com", PASSWORD)
    await c.aclose()
    async with db.sessionmaker()() as s:
        await s.execute(update(User).where(User.email == "blocked-sso@example.com").values(status="blocked"))
        await s.commit()

    _, jwk, jwks = _make_rsa_jwk()
    with respx.mock(assert_all_mocked=False) as router:
        _mock_provider(router, "google", jwks, id_token="placeholder")
        start = await api.get("/auth/google/start", follow_redirects=False)
        qs = parse_qs(urlparse(start.headers["location"]).query)
        tok = _sign_id_token(
            jwk,
            iss="https://accounts.google.com",
            aud="google-client-id",
            sub="g-blk-1",
            email="blocked-sso@example.com",
            email_verified=True,
            nonce=qs["nonce"][0],
        )
        _mock_provider(router, "google", jwks, id_token=tok)
        cb = await api.get(f"/auth/google/callback?code=c1&state={qs['state'][0]}", follow_redirects=False)
        assert cb.status_code == 302
        assert "error=account_blocked" in cb.headers["location"]
        assert "refresh_token" not in cb.cookies
