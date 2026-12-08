"""Email sending (SRS FR-11). ConsoleEmail for local/test; plug SES/SendGrid for staging+prod."""

import logging
from dataclasses import dataclass
from typing import Protocol

from app.core.config import get_settings

log = logging.getLogger(__name__)


@dataclass
class EmailMessage:
    to: str
    kind: str  # verify_email | reset_password | report_ready | reminder
    subject: str
    body: str


class EmailService(Protocol):
    async def send(self, msg: EmailMessage) -> None: ...


OUTBOX: list[EmailMessage] = []  # inspected by tests and handy in local dev


class ConsoleEmail:
    async def send(self, msg: EmailMessage) -> None:
        OUTBOX.append(msg)
        log.warning("EMAIL to=%s subject=%s\n%s", msg.to, msg.subject, msg.body)


def get_email() -> EmailService:
    # TODO(ADR-005 follow-up): return SesEmail() when ENVIRONMENT is staging/production.
    return ConsoleEmail()


def verification_email(to: str, token: str) -> EmailMessage:
    url = f"{get_settings().frontend_url}/verify-email?token={token}"
    return EmailMessage(
        to=to,
        kind="verify_email",
        subject="Verify your email",
        body=f"Welcome! Confirm your email to start practising:\n{url}\n\nThis link is valid for 24 hours.",
    )


def reset_email(to: str, token: str) -> EmailMessage:
    url = f"{get_settings().frontend_url}/reset-password?token={token}"
    return EmailMessage(
        to=to,
        kind="reset_password",
        subject="Reset your password",
        body=f"Use this link to set a new password:\n{url}\n\nIf you didn't ask for this, ignore this email.",
    )
