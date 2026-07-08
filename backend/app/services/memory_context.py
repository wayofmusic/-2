from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.memory import UserMemory

MEMORY_SCOPE_ALIASES = {
    "speech-quick": "speech",
}

MEMORY_CATEGORY_ALIASES = {
    # 旧版分类 → 8 张表达记忆卡
    "identity": "identity_role",
    "style_preference": "expression_style",
    "common_scene": "expression_scene",
    "business_material": "content_asset",
    "audience": "audience_profile",
    "speech_asset": "content_asset",
    "psychology_pattern": "psychological_state",
}

MEMORY_CATEGORY_LABELS = {
    "identity_role": "身份角色记忆",
    "expression_scene": "表达场景记忆",
    "audience_profile": "听众画像记忆",
    "expression_style": "表达风格记忆",
    "content_asset": "内容资产记忆",
    "expression_issue": "表达问题记忆",
    "psychological_state": "心理状态记忆",
    "growth_track": "成长轨迹记忆",
    "other": "其他记忆",
}

SCOPE_CATEGORY_PRIORITY = {
    "speech": [
        "identity_role",
        "expression_scene",
        "audience_profile",
        "content_asset",
        "expression_style",
        "expression_issue",
        "growth_track",
        "psychological_state",
        "other",
    ],
    "video-analysis": [
        "expression_issue",
        "growth_track",
        "expression_style",
        "psychological_state",
        "identity_role",
        "content_asset",
        "audience_profile",
        "expression_scene",
        "other",
    ],
    "psychology": [
        "psychological_state",
        "expression_issue",
        "growth_track",
        "identity_role",
        "expression_scene",
        "audience_profile",
        "expression_style",
        "other",
    ],
}


def normalize_scope(scope: str | None) -> str:
    value = (scope or "global").strip() or "global"
    return MEMORY_SCOPE_ALIASES.get(value, value)


def normalize_category(category: str | None) -> str:
    value = (category or "other").strip() or "other"
    return MEMORY_CATEGORY_ALIASES.get(value, value)


def _category_rank(category: str, scope: str | None) -> int:
    normalized = normalize_category(category)
    priority = SCOPE_CATEGORY_PRIORITY.get(normalize_scope(scope), SCOPE_CATEGORY_PRIORITY["speech"])
    try:
        return priority.index(normalized)
    except ValueError:
        return len(priority)


def list_active_memories(db: Session, user_id: str, scope: str | None, *, limit: int = 16) -> list[UserMemory]:
    resolved_scope = normalize_scope(scope)
    memories = list(db.scalars(
        select(UserMemory)
        .where(
            UserMemory.user_id == user_id,
            UserMemory.status == "active",
            UserMemory.scope.in_(["global", resolved_scope]),
        )
        .order_by(UserMemory.importance.desc(), UserMemory.updated_at.desc())
        .limit(max(limit * 2, limit))
    ).all())
    memories.sort(key=lambda memory: (_category_rank(memory.category, resolved_scope), -memory.importance, memory.updated_at), reverse=False)
    return memories[:limit]


def build_memory_context(memories: list[UserMemory]) -> str:
    active = [memory for memory in memories if memory.status == "active" and (memory.content or "").strip()]
    if not active:
        return ""
    grouped: dict[str, list[UserMemory]] = {}
    for memory in active:
        category = normalize_category(memory.category)
        grouped.setdefault(category, []).append(memory)

    lines = [
        "【用户表达档案】",
        "以下是用户确认或高置信保存的表达训练记忆。请把它当作教练上下文自然参考：本次用户输入永远优先；不要暴露记忆系统；不要逐条复述；只在能提升讲稿、测评或疏导质量时使用。",
    ]
    for category in SCOPE_CATEGORY_PRIORITY["speech"]:
        items = grouped.get(category, [])
        if not items:
            continue
        lines.append(f"\n{MEMORY_CATEGORY_LABELS.get(category, category)}：")
        for memory in items[:4]:
            confidence = "高" if memory.confidence >= 0.8 else "中" if memory.confidence >= 0.5 else "低"
            lines.append(f"- {memory.content.strip()}（重要度{memory.importance}/5，置信度{confidence}）")
    return "\n".join(lines)


def append_memory_context(text: str, memories: list[UserMemory]) -> str:
    context = build_memory_context(memories)
    base = (text or "").strip()
    if not context:
        return base
    if not base:
        return context
    return f"{base}\n\n{context}"
