from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints
from typing import Annotated


Username = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=64)]
Password = Annotated[str, Field(min_length=8, max_length=128)]


class RegisterRequest(BaseModel):
    email: EmailStr
    password: Password
    username: Username


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class GoogleLoginRequest(BaseModel):
    credential: str = Field(min_length=20, max_length=8192)


class LinkGoogleRequest(GoogleLoginRequest):
    pass


class PasswordResetRequest(BaseModel):
    email: EmailStr


class PasswordResetConfirmRequest(BaseModel):
    token: str = Field(min_length=20, max_length=256)
    password: Password


class EmailTokenRequest(BaseModel):
    token: str = Field(min_length=20, max_length=256)


class ProfileUpdateRequest(BaseModel):
    username: Username
    status: Annotated[str, StringConstraints(strip_whitespace=True, max_length=120)] = "Available"


class UserResponse(BaseModel):
    id: UUID
    email: EmailStr | None
    username: str
    display_name: str
    bio: str | None
    profile_picture: str | None
    avatar_url: str | None
    status: str
    email_verified: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class MessageResponse(BaseModel):
    message: str

