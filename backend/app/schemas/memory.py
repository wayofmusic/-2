from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

MemoryScope = Literal["global", "speech", "speech-quick", "psychology", "video-analysis"]
MemoryCategory = Literal[
    # 8 张“用户表达记忆卡”
    "identity_role",          # 身份角色：用户是谁、行业、职业角色、阶段、专业标签
    "expression_scene",       # 表达场景：述职、路演、招商、答辩、直播、培训等
    "audience_profile",       # 听众画像：听众身份、关注点、顾虑、决策标准
    "expression_style",       # 表达风格：语气、结构、情绪强度、故事化/数据化偏好
    "content_asset",          # 内容资产：个人故事、项目案例、产品亮点、数据、金句
    "expression_issue",       # 表达问题：逻辑、语速、台风、说服力、结尾行动等短板
    "psychological_state",    # 心理状态：紧张触发、负面信念、适合的支持方式
    "growth_track",           # 成长轨迹：训练主题、测评分数、进步、下次重点
    # 兼容旧版分类
    "identity",
    "style_preference",
    "common_scene",
    "business_material",
    "audience",
    "speech_asset",
    "psychology_pattern",
    "other",
]
MemoryStatus = Literal["active", "pending", "archived", "rejected"]


class UserMemoryCreate(BaseModel):
    scope: MemoryScope = "global"
    category: MemoryCategory = "other"
    content: str = Field(min_length=1, max_length=1000)
    source: str = Field(default="manual", max_length=40)
    importance: int = Field(default=3, ge=1, le=5)
    confidence: float = Field(default=1.0, ge=0, le=1)
    status: MemoryStatus = "active"


class UserMemoryUpdate(BaseModel):
    scope: MemoryScope | None = None
    category: MemoryCategory | None = None
    content: str | None = Field(default=None, min_length=1, max_length=1000)
    importance: int | None = Field(default=None, ge=1, le=5)
    status: MemoryStatus | None = None


class UserMemoryPublic(BaseModel):
    id: str
    user_id: str
    scope: str
    category: str
    content: str
    source: str
    importance: int
    confidence: float
    status: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class MemoryExtractRequest(BaseModel):
    scope: MemoryScope = "speech"
    text: str = Field(min_length=1, max_length=20000)


class MemoryExtractCandidate(BaseModel):
    scope: str
    category: str
    content: str
    importance: int = Field(ge=1, le=5)
    confidence: float = Field(ge=0, le=1)
    reason: str = ""


class MemoryExtractResponse(BaseModel):
    memories: list[MemoryExtractCandidate]
