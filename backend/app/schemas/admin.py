from datetime import datetime

from pydantic import BaseModel, EmailStr, Field


class AdminUserUpdate(BaseModel):
    points: int | None = Field(default=None, ge=0)
    credits: int | None = Field(default=None, ge=0)
    tier: str | None = Field(default=None, pattern="^(regular|vip)$")
    role: str | None = Field(default=None, pattern="^(user|admin)$")
    vip_expires_at: datetime | None = None
    is_active: bool | None = None


class SystemPromptPayload(BaseModel):
    video_analysis_prompt: str | None = None
    speech_generator_chat_prompt: str | None = None
    speech_interview_prompt: str | None = None
    psychology_prompt: str | None = None
    memory_extraction_prompt: str | None = None


class FeatureFlagsPayload(BaseModel):
    wechat_pay_enabled: bool = False
    checkin_enabled: bool = False


class FeatureFlagPayload(BaseModel):
    enabled: bool


class AIConfigPayload(BaseModel):
    video_direct_upload_enabled: bool = False
    provider_type: str = Field(default="google", pattern="^(google|custom)$")
    custom_base_url: str | None = None
    custom_model: str | None = None
    custom_api_key: str | None = None
    is_paid_enabled: bool = False
    paid_base_url: str | None = None
    paid_model: str | None = None
    paid_api_key: str | None = None
    video_provider_type: str = Field(default="google", pattern="^(google|custom)$")
    video_base_url: str | None = None
    video_model: str | None = None
    video_api_key: str | None = None


class AIConfigTestPayload(BaseModel):
    video_direct_upload_enabled: bool = False
    provider_type: str = Field(default="google", pattern="^(google|custom)$")
    custom_base_url: str | None = None
    custom_model: str | None = None
    custom_api_key: str | None = None
    is_paid_enabled: bool = False
    paid_base_url: str | None = None
    paid_model: str | None = None
    paid_api_key: str | None = None
    video_provider_type: str = Field(default="google", pattern="^(google|custom)$")
    video_base_url: str | None = None
    video_model: str | None = None
    video_api_key: str | None = None
    target: str = Field(default="custom", pattern="^(custom|paid|video)$")


class AIConfigTestResult(BaseModel):
    ok: bool
    message: str
    provider: str
    model: str | None = None


class KnowledgeItemPayload(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    module: str = Field(pattern="^(speech|psychology|both)$")
    keywords: str = Field(min_length=1)
    content: str = Field(min_length=1)


class KnowledgeItemPublic(KnowledgeItemPayload):
    id: str

    model_config = {"from_attributes": True}


class AdminBootstrapPayload(BaseModel):
    email: EmailStr
