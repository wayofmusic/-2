from datetime import datetime

from pydantic import BaseModel, EmailStr, Field


class UserPublic(BaseModel):
    id: str
    email: EmailStr
    display_name: str | None
    photo_url: str | None
    phone: str | None = None
    points: int
    credits: int
    tier: str
    vip_expires_at: datetime | None
    role: str
    theme: str
    locale: str
    check_in_count: int
    last_check_in_at: datetime | None
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class UserProfileUpdate(BaseModel):
    display_name: str | None = Field(default=None, max_length=120)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=30)
    theme: str | None = Field(default=None, pattern="^(light|dark|system)$")
    locale: str | None = Field(default=None, max_length=10)


class PasswordUpdateRequest(BaseModel):
    current_password: str | None = Field(default=None, min_length=8, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class PointsConsumeRequest(BaseModel):
    points: int = Field(ge=0)
    credits: int = Field(ge=0)
