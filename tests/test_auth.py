"""Unit and integration tests for DataPulse authentication system."""

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings
from app.core.security import (
    create_access_token,
    decode_access_token,
    get_password_hash,
    verify_password,
)


def test_settings_requires_secret_key(monkeypatch: pytest.MonkeyPatch):
    """Verify application Settings fails safely when SECRET_KEY is missing."""
    monkeypatch.delenv("SECRET_KEY", raising=False)
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_password_hashing():
    """Verify PBKDF2-HMAC-SHA256 hashing and constant-time verification."""
    password = "SuperSecretPassword123!"
    hashed = get_password_hash(password)

    assert hashed.startswith("pbkdf2_sha256$600000$")
    assert verify_password(password, hashed) is True
    assert verify_password("WrongPassword!", hashed) is False
    assert verify_password("", hashed) is False
    assert verify_password(password, "malformed_hash") is False


def test_jwt_token_creation_and_validation():
    """Verify HS256 JWT creation, payload retrieval, and tamper detection."""
    data = {"sub": "42", "email": "test@datapulse.io", "role": "admin"}
    token = create_access_token(data)

    decoded = decode_access_token(token)
    assert decoded is not None
    assert decoded["sub"] == "42"
    assert decoded["email"] == "test@datapulse.io"
    assert decoded["role"] == "admin"
    assert "exp" in decoded

    # Tampered token
    tampered = token[:-4] + "abcd"
    assert decode_access_token(tampered) is None

    # Invalid structure
    assert decode_access_token("not.a.valid.jwt") is None


def test_user_registration_flow(client: TestClient):
    """Test registration endpoint with success, token return, and conflict."""
    payload = {
        "email": "analyst@datapulse.io",
        "password": "SecurePassword2026!",
        "full_name": "Senior Supply Chain Analyst",
        "role": "analyst",
    }
    resp = client.post("/api/v1/auth/register", json=payload)
    assert resp.status_code == 201
    data = resp.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"
    assert data["user"]["email"] == "analyst@datapulse.io"
    assert data["user"]["full_name"] == "Senior Supply Chain Analyst"
    assert data["user"]["role"] == "analyst"
    assert data["user"]["is_active"] is True

    # Duplicate registration
    dup_resp = client.post("/api/v1/auth/register", json=payload)
    assert dup_resp.status_code == 409
    assert "already exists" in dup_resp.json()["detail"]


def test_user_registration_validation(client: TestClient):
    """Ensure weak passwords and invalid emails are rejected."""
    # Short password
    resp = client.post(
        "/api/v1/auth/register",
        json={
            "email": "valid@datapulse.io",
            "password": "short",
            "full_name": "Short Pwd User",
        },
    )
    assert resp.status_code == 422

    # Invalid email
    resp_bad_email = client.post(
        "/api/v1/auth/register",
        json={
            "email": "not-an-email",
            "password": "ValidPassword123!",
            "full_name": "Bad Email User",
        },
    )
    assert resp_bad_email.status_code == 422


def test_login_and_me_endpoints(client: TestClient):
    """Test login with credentials, obtaining token, and querying /me."""
    # Register user
    reg_payload = {
        "email": "operator@datapulse.io",
        "password": "OperatorPass123!",
        "full_name": "Lead Pipeline Operator",
        "role": "operator",
    }
    client.post("/api/v1/auth/register", json=reg_payload)

    # Valid Login
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "operator@datapulse.io", "password": "OperatorPass123!"},
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]
    assert token

    # Invalid Login - Wrong password
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "operator@datapulse.io", "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401
    assert "Invalid email or password" in bad_login.json()["detail"]

    # Invalid Login - Non-existent email
    no_user = client.post(
        "/api/v1/auth/login",
        json={"email": "nonexistent@datapulse.io", "password": "SomePassword1!"},
    )
    assert no_user.status_code == 401

    # Call /me with valid token
    me_resp = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_resp.status_code == 200
    me_data = me_resp.json()
    assert me_data["email"] == "operator@datapulse.io"
    assert me_data["full_name"] == "Lead Pipeline Operator"
    assert me_data["role"] == "operator"

    # Call /me with invalid token
    bad_token_resp = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer invalid_token_xyz"},
    )
    assert bad_token_resp.status_code == 401

    # Call /me without token
    no_token_resp = client.get("/api/v1/auth/me")
    assert no_token_resp.status_code == 401


def test_logout_endpoint(client: TestClient):
    """Test logout endpoint with active bearer token."""
    reg_payload = {
        "email": "logout_user@datapulse.io",
        "password": "ValidPassword123!",
        "full_name": "Logout Test User",
    }
    reg_resp = client.post("/api/v1/auth/register", json=reg_payload)
    token = reg_resp.json()["access_token"]

    logout_resp = client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert logout_resp.status_code == 200
    assert "Successfully logged out" in logout_resp.json()["message"]
