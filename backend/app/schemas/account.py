from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints


NewPassword = Annotated[str, Field(min_length=8, max_length=128)]


class ChangePasswordRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    current_password: str = Field(min_length=1, max_length=128)
    new_password: NewPassword


class DeleteAccountRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    confirm_username: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]
    confirmation: Literal["DELETE"]
    password: str | None = Field(default=None, max_length=128)


class SecurityInfoResponse(BaseModel):
    email: EmailStr | None
    email_verified: bool
    has_password: bool
    google_linked: bool
    active_sessions: int
    created_at: datetime
