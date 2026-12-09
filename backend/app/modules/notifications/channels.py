"""Notification delivery channel adapters (SMTP email, no-op SMS)."""

import asyncio
import logging
import smtplib
from email.message import EmailMessage
from typing import Protocol

from app.core.config import Settings

logger = logging.getLogger(__name__)


class EmailChannel(Protocol):
    """Abstraction for transactional email delivery."""

    async def send_email(self, *, to_email: str, subject: str, body: str) -> None: ...


class SmsChannel(Protocol):
    """Interface-only SMS adapter (no-op in v1 per specification)."""

    async def send_sms(self, *, phone: str, message: str) -> None: ...


class SmtpEmailChannel:
    """Async wrapper over standard smtplib for Mailpit/SMTP relays."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings

    async def send_email(self, *, to_email: str, subject: str, body: str) -> None:
        if not self._settings.smtp_host:
            logger.info("Skipping SMTP email (SMTP_HOST unset) to=%s subject=%s", to_email, subject)
            return

        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = self._settings.smtp_from_email
        msg["To"] = to_email
        msg.set_content(body)

        def _deliver() -> None:
            assert self._settings.smtp_host
            with smtplib.SMTP(
                self._settings.smtp_host, self._settings.smtp_port, timeout=5
            ) as server:
                if self._settings.smtp_use_tls:
                    server.starttls()
                if self._settings.smtp_username and self._settings.smtp_password:
                    server.login(self._settings.smtp_username, self._settings.smtp_password)
                server.send_message(msg)

        await asyncio.to_thread(_deliver)


class NoOpSmsChannel:
    """No-op SMS placeholder implementing SmsChannel contract without vendor lock-in."""

    async def send_sms(self, *, phone: str, message: str) -> None:
        logger.debug("SMS channel is a no-op in v1 (phone=%s, len=%d)", phone, len(message))
