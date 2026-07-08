from sqlalchemy import Boolean, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin


class SystemPrompt(TimestampMixin, Base):
    __tablename__ = "system_prompts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    video_analysis_prompt: Mapped[str | None] = mapped_column(Text, nullable=True)
    speech_generator_chat_prompt: Mapped[str | None] = mapped_column(Text, nullable=True)
    speech_interview_prompt: Mapped[str | None] = mapped_column(Text, nullable=True)
    psychology_prompt: Mapped[str | None] = mapped_column(Text, nullable=True)
    memory_extraction_prompt: Mapped[str | None] = mapped_column(Text, nullable=True)


class FeatureFlag(TimestampMixin, Base):
    __tablename__ = "feature_flags"

    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    description: Mapped[str | None] = mapped_column(String(255), nullable=True)


class AIProviderConfig(TimestampMixin, Base):
    __tablename__ = "ai_provider_configs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    provider_type: Mapped[str] = mapped_column(String(20), default="google", nullable=False)
    custom_base_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    custom_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    custom_api_key: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_paid_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    paid_base_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    paid_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    paid_api_key: Mapped[str | None] = mapped_column(String(500), nullable=True)
    video_provider_type: Mapped[str] = mapped_column(String(20), default="google", nullable=False)
    video_base_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    video_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    video_api_key: Mapped[str | None] = mapped_column(String(500), nullable=True)
