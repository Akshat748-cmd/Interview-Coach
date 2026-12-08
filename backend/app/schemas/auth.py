import re
from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator


def _password_policy(v: str) -> str:
    # SRS FR-01: min 8 characters with at least 1 number.
    if len(v) < 8 or not re.search(r"\d", v):
        raise ValueError("Password must be at least 8 characters and contain a number")
    return v


def _terms_required(v: bool) -> bool:
    if not v:
        raise ValueError("Terms and privacy policy must be accepted")
    return v


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=128)
    name: str | None = Field(default=None, max_length=200)
    accept_terms: bool
    consent_recording: bool = False
    consent_marketing: bool = False
    captcha_token: str | None = Field(default=None, max_length=4096)

    _pw = field_validator("password")(_password_policy)
    _terms = field_validator("accept_terms")(_terms_required)


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=128)


class TokenIn(BaseModel):
    token: str = Field(max_length=2000)


class EmailIn(BaseModel):
    email: EmailStr


class ForgotPasswordIn(EmailIn):
    captcha_token: str | None = Field(default=None, max_length=4096)


class ResetPasswordIn(BaseModel):
    token: str = Field(max_length=2000)
    password: str = Field(max_length=128)

    _pw = field_validator("password")(_password_policy)


class ConsentsIn(BaseModel):
    accept_terms: bool
    consent_recording: bool = False

    _terms = field_validator("accept_terms")(_terms_required)


class ProfileOut(BaseModel):
    name: str | None = None
    experience_years: float | None = None
    current_role: str | None = None


class ProfileUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=200)
    experience_years: float | None = Field(default=None, ge=0, le=60)
    current_role: str | None = Field(default=None, max_length=200)


class UserOut(BaseModel):
    id: str
    email: str
    role: str
    status: str
    email_verified: bool
    terms_accepted: bool = True
    profile: ProfileOut
    created_at: datetime


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class Page(BaseModel):
    items: list[UserOut]
    page: int
    size: int
    total: int
