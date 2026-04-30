from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class ChatMessagePayload(BaseModel):
    role: Literal["user", "model", "assistant", "system"]
    content: str = Field(min_length=1)


class ChatSessionCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    messages: list[ChatMessagePayload]
    extra_data: dict[str, Any] | None = None


class ChatSessionUpdate(ChatSessionCreate):
    pass


class ChatMessagePublic(BaseModel):
    id: str
    role: str
    content: str
    sort_order: int

    model_config = {"from_attributes": True}


class ChatSessionPublic(BaseModel):
    id: str
    user_id: str
    type: str
    title: str
    extra_data: dict[str, Any] | None
    created_at: datetime
    updated_at: datetime
    messages: list[ChatMessagePublic]

    model_config = {"from_attributes": True}
