"""Lightweight SMTP email transport and background dispatcher (adapted from RetailOps V1)."""

from __future__ import annotations

import logging
import os
import smtplib
import ssl
from collections.abc import Mapping
from dataclasses import dataclass
from email.message import EmailMessage
from typing import Protocol

from fastapi import BackgroundTasks

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class RenderedEmail:
    subject: str
    text: str


@dataclass(frozen=True, slots=True)
class EmailSettings:
    enabled: bool
    smtp_host: str | None
    smtp_port: int
    smtp_username: str | None
    smtp_password: str | None
    smtp_from_address: str
    smtp_starttls: bool
    smtp_timeout_seconds: float


def build_email_settings(environment: Mapping[str, str] | None = None) -> EmailSettings:
    values = os.environ if environment is None else environment
    raw_enabled = values.get("SCMS_EMAIL_ENABLED", "false").strip().casefold()
    enabled = raw_enabled in {"1", "true", "yes", "on"}
    smtp_host = values.get("SMTP_HOST", "").strip() or None
    raw_port = values.get("SMTP_PORT", "587").strip() or "587"
    smtp_port = int(raw_port)
    smtp_username = values.get("SMTP_USERNAME", "").strip() or None
    smtp_password = values.get("SMTP_PASSWORD", "") or None
    smtp_from_address = values.get("SMTP_FROM_ADDRESS", "").strip() or "no-reply@scms.local"
    raw_starttls = values.get("SMTP_STARTTLS", "true").strip().casefold()
    smtp_starttls = raw_starttls in {"1", "true", "yes", "on"}
    raw_timeout = values.get("SMTP_TIMEOUT_SECONDS", "10").strip() or "10"
    smtp_timeout_seconds = float(raw_timeout)
    return EmailSettings(
        enabled=enabled,
        smtp_host=smtp_host,
        smtp_port=smtp_port,
        smtp_username=smtp_username,
        smtp_password=smtp_password,
        smtp_from_address=smtp_from_address,
        smtp_starttls=smtp_starttls,
        smtp_timeout_seconds=smtp_timeout_seconds,
    )


class EmailTransport(Protocol):
    def send(self, *, recipient: str, email: RenderedEmail) -> None: ...


class NoopEmailTransport:
    """Safe no-op transport used when SCMS_EMAIL_ENABLED is false (e.g. offline demo)."""

    def send(self, *, recipient: str, email: RenderedEmail) -> None:
        logger.info(
            "email_skipped_disabled",
            extra={"recipient_domain": recipient.partition("@")[2], "subject": email.subject},
        )


class InMemoryEmailTransport:
    """In-memory capture transport for unit/API tests."""

    def __init__(self) -> None:
        self.sent: list[tuple[str, RenderedEmail]] = []

    def send(self, *, recipient: str, email: RenderedEmail) -> None:
        self.sent.append((recipient, email))


class SmtpEmailTransport:
    """SMTP transport adapted from RetailOps V1 with bounded network timeouts."""

    def __init__(self, settings: EmailSettings) -> None:
        self._settings = settings

    def send(self, *, recipient: str, email: RenderedEmail) -> None:
        if not self._settings.smtp_host:
            logger.warning("email_skipped_missing_smtp_host")
            return
        message = EmailMessage()
        message["From"] = self._settings.smtp_from_address
        message["To"] = recipient
        message["Subject"] = email.subject
        message.set_content(email.text)
        with smtplib.SMTP(
            self._settings.smtp_host,
            self._settings.smtp_port,
            timeout=self._settings.smtp_timeout_seconds,
        ) as client:
            client.ehlo()
            if self._settings.smtp_starttls:
                client.starttls(context=ssl.create_default_context())
                client.ehlo()
            if self._settings.smtp_username:
                if not self._settings.smtp_password:
                    raise RuntimeError("SMTP_PASSWORD is required when SMTP_USERNAME is set")
                client.login(self._settings.smtp_username, self._settings.smtp_password)
            client.send_message(message)


def build_email_transport(settings: EmailSettings | None = None) -> EmailTransport:
    resolved = settings or build_email_settings()
    if not resolved.enabled:
        return NoopEmailTransport()
    return SmtpEmailTransport(resolved)


def _send_safely(transport: EmailTransport, *, recipient: str, email: RenderedEmail) -> None:
    try:
        transport.send(recipient=recipient, email=email)
    except Exception as exc:  # pragma: no cover - defensive background guard
        logger.warning(
            "email_delivery_failed",
            extra={"error_type": type(exc).__name__, "subject": email.subject},
        )


def dispatch_email_background(
    background_tasks: BackgroundTasks | None,
    *,
    recipient: str,
    email: RenderedEmail,
    transport: EmailTransport | None = None,
) -> None:
    """Queue email delivery after response without failing the primary transaction."""
    if not recipient or background_tasks is None:
        return
    resolved_transport = transport or build_email_transport()
    background_tasks.add_task(
        _send_safely,
        resolved_transport,
        recipient=recipient,
        email=email,
    )
