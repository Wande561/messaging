import smtplib
from email.message import EmailMessage

from app.core.config import Settings, get_settings


class EmailDeliveryError(Exception):
    pass


class SMTPEmailSender:
    def __init__(self, settings: Settings | None = None):
        self.settings = settings or get_settings()

    def _send(self, recipient: str, subject: str, body: str) -> None:
        settings = self.settings
        if not settings.smtp_host or not settings.smtp_from_email:
            raise EmailDeliveryError("Email provider is not configured")

        message = EmailMessage()
        message["From"] = settings.smtp_from_email
        message["To"] = recipient
        message["Subject"] = subject
        message.set_content(body)

        try:
            if settings.smtp_use_ssl:
                with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
                    if settings.smtp_username:
                        smtp.login(settings.smtp_username, settings.smtp_password or "")
                    smtp.send_message(message)
            else:
                with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
                    if settings.smtp_use_tls:
                        smtp.starttls()
                    if settings.smtp_username:
                        smtp.login(settings.smtp_username, settings.smtp_password or "")
                    smtp.send_message(message)
        except (OSError, smtplib.SMTPException) as exc:
            raise EmailDeliveryError("Email provider delivery failed") from exc

    def send_verification(self, recipient: str, url: str) -> None:
        self._send(recipient, "Verify your Engage email", f"Verify your email address using this link:\n\n{url}\n")

    def send_password_reset(self, recipient: str, url: str) -> None:
        self._send(recipient, "Reset your Engage password", f"Reset your password using this link:\n\n{url}\n")

