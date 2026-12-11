from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Engage API"
    environment: str = "development"
    database_url: str = "postgresql+psycopg://engage:engage@localhost:5432/engage"
    frontend_origins: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]
    google_client_id: str | None = None
    frontend_base_url: str = "http://localhost:5173"
    dev_login_token: str | None = None
    session_cookie_name: str = "engage_session"
    session_cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    session_ttl_hours: int = Field(default=168, gt=0)
    verification_token_ttl_minutes: int = Field(default=60, gt=0)
    password_reset_token_ttl_minutes: int = Field(default=30, gt=0)
    auth_rate_limit_requests: int = Field(default=10, gt=0)
    auth_rate_limit_window_seconds: int = Field(default=900, gt=0)
    upload_dir: str = "uploads"
    frontend_dist: str | None = None
    max_avatar_bytes: int = Field(default=5 * 1024 * 1024, gt=0)
    avatar_max_dimension: int = Field(default=1024, ge=64, le=4096)
    attachment_storage: str = "auto"
    r2_account_id: str | None = None
    r2_access_key_id: str | None = None
    r2_secret_access_key: str | None = None
    r2_bucket: str | None = None
    max_attachment_bytes: int = Field(default=25 * 1024 * 1024, gt=0)
    max_image_attachment_bytes: int = Field(default=10 * 1024 * 1024, gt=0)
    vapid_public_key: str | None = None
    vapid_private_key: str | None = None
    vapid_subject: str = "mailto:admin@engage.local"
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: str | None = None
    smtp_from_email: str | None = None
    smtp_use_tls: bool = True
    smtp_use_ssl: bool = False

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    @field_validator("database_url")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        """Accept Neon/Vercel postgres URLs with psycopg 3."""
        if value.startswith("postgres://"):
            return "postgresql+psycopg://" + value[len("postgres://"):]
        if value.startswith("postgresql://"):
            return "postgresql+psycopg://" + value[len("postgresql://"):]
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()

