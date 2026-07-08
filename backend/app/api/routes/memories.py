import json
import re
import zipfile
from io import BytesIO
from xml.etree import ElementTree

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.memory import UserMemory
from app.models.settings import SystemPrompt
from app.models.user import User
from app.schemas.memory import MemoryExtractCandidate, MemoryExtractRequest, MemoryExtractResponse, UserMemoryCreate, UserMemoryPublic, UserMemoryUpdate
from app.services.ai_proxy import generate_text
from app.services.memory_context import normalize_category

router = APIRouter()

DEFAULT_MEMORY_EXTRACTION_PROMPT = """
你是 SpeechPro 的「用户表达记忆提炼官」。你的任务不是写讲稿，而是从用户上传资料、对话记录、讲稿、测评报告、心理疏导记录中，提炼可长期复用的用户表达记忆。

核心目标：把用户的每一次输入和训练，转化为可调用的表达资产，让 SpeechPro 后续生成讲稿、测评反馈、心理疏导和训练建议时更懂用户。

请将信息归入以下 8 类记忆之一：
1. identity_role：身份角色记忆。用户是谁、职业、行业、阶段、身份标签。
2. expression_scene：表达场景记忆。演讲、汇报、路演、答辩、会议、直播、培训等场景。
3. audience_profile：听众画像记忆。用户通常面对谁表达，听众关注什么、顾虑什么、如何决策。
4. expression_style：表达风格记忆。偏好的语气、语言风格、结构方式、情绪强度、故事化/数据化倾向。
5. content_asset：内容资产记忆。用户的故事、案例、产品亮点、成果数据、常用观点、金句。
6. expression_issue：表达问题记忆。结构、逻辑、语速、节奏、说服力、台风、结尾行动等问题。
7. psychological_state：心理状态记忆。表达焦虑、担心、负面信念、适合的鼓励方式。
8. growth_track：成长轨迹记忆。最近练习主题、测评结果、进步情况、下次训练重点。

提炼原则：
- 只提炼对后续表达训练有长期价值的信息。
- 不保存一次性临时主题、无关闲聊、明显不准确或无复用价值的信息。
- 不把 AI 自己生成但用户没有确认的内容直接当成用户事实。
- 用户修改、保存、复制、反复使用的信息优先级更高。
- 视频/音频测评报告中的问题可进入 expression_issue / growth_track。
- 心理疏导对话中的焦虑和信念只保存与表达训练直接相关的信息。
- 不保存密码、密钥、身份证号、银行卡号等敏感信息。
- 所有推断必须给置信度；敏感或不确定信息用 pending 状态待用户确认。

输出严格 JSON：
{{"memories":[{{"scope":"global|speech|psychology|video-analysis","category":"identity_role|expression_scene|audience_profile|expression_style|content_asset|expression_issue|psychological_state|growth_track|other","content":"一条可长期复用的表达记忆，80字以内","importance":1-5,"confidence":0-1,"status":"active|pending","reason":"为什么保存/更新"}}]}}
如果没有值得保存的信息，输出 {{"memories":[]}}。
默认 scope 可参考：{scope}

文本：
{text}
""".strip()


def _render_memory_extraction_prompt(template: str, *, scope: str, text: str) -> str:
    if "{scope}" in template or "{text}" in template:
        return template.replace("{scope}", scope).replace("{text}", text)
    return f"{template.strip()}\n\n默认 scope 可参考：{scope}\n\n文本：\n{text}"


def _get_memory_extraction_prompt(db: Session, *, scope: str, text: str) -> str:
    prompts = db.get(SystemPrompt, 1)
    template = (getattr(prompts, "memory_extraction_prompt", None) or DEFAULT_MEMORY_EXTRACTION_PROMPT).strip()
    return _render_memory_extraction_prompt(template, scope=scope, text=text)


def _get_user_memory(db: Session, user_id: str, memory_id: str) -> UserMemory:
    memory = db.scalar(select(UserMemory).where(UserMemory.id == memory_id, UserMemory.user_id == user_id))
    if not memory:
        raise HTTPException(status_code=404, detail="Memory not found")
    return memory


@router.get("", response_model=list[UserMemoryPublic])
def list_memories(
    scope: str | None = None,
    status: str = "active",
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[UserMemoryPublic]:
    query = select(UserMemory).where(UserMemory.user_id == current_user.id)
    if status:
        query = query.where(UserMemory.status == status)
    if scope:
        query = query.where(UserMemory.scope.in_(["global", scope]))
    memories = db.scalars(query.order_by(UserMemory.importance.desc(), UserMemory.updated_at.desc())).all()
    return [UserMemoryPublic.model_validate(memory) for memory in memories]


@router.post("", response_model=UserMemoryPublic)
def create_memory(
    payload: UserMemoryCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserMemoryPublic:
    data = payload.model_dump()
    data["category"] = normalize_category(data.get("category"))
    memory = UserMemory(user_id=current_user.id, **data)
    db.add(memory)
    db.commit()
    db.refresh(memory)
    return UserMemoryPublic.model_validate(memory)


@router.patch("/{memory_id}", response_model=UserMemoryPublic)
def update_memory(
    memory_id: str,
    payload: UserMemoryUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserMemoryPublic:
    memory = _get_user_memory(db, current_user.id, memory_id)
    for key, value in payload.model_dump(exclude_unset=True).items():
        if key == "category":
            value = normalize_category(value)
        setattr(memory, key, value)
    db.add(memory)
    db.commit()
    db.refresh(memory)
    return UserMemoryPublic.model_validate(memory)


@router.delete("/{memory_id}")
def delete_memory(
    memory_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    memory = _get_user_memory(db, current_user.id, memory_id)
    db.delete(memory)
    db.commit()
    return {"ok": True}


def _parse_json_object(text: str) -> dict:
    cleaned = (text or "").strip()
    cleaned = re.sub(r"^```(?:json)?", "", cleaned).strip()
    cleaned = re.sub(r"```$", "", cleaned).strip()
    match = re.search(r"\{.*\}", cleaned, re.S)
    if match:
        cleaned = match.group(0)
    return json.loads(cleaned)


def _decode_uploaded_memory_file(filename: str, content_type: str | None, data: bytes) -> str:
    name = (filename or "").lower()
    if len(data) > 2 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="文件不能超过 2MB")
    if name.endswith(".docx") or content_type == "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
        try:
            with zipfile.ZipFile(BytesIO(data)) as docx:
                xml = docx.read("word/document.xml")
            root = ElementTree.fromstring(xml)
            namespace = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
            paragraphs: list[str] = []
            for para in root.iter(f"{namespace}p"):
                text = "".join(node.text or "" for node in para.iter(f"{namespace}t")).strip()
                if text:
                    paragraphs.append(text)
            return "\n".join(paragraphs)
        except Exception as exc:
            raise HTTPException(status_code=400, detail="DOCX 文档解析失败，请改为复制文本或上传 txt/md") from exc
    if name.endswith(".pdf") or content_type == "application/pdf":
        raise HTTPException(status_code=400, detail="暂不直接解析 PDF，请先导出为 txt/md/docx 或复制文本粘贴分析")
    for encoding in ("utf-8", "utf-8-sig", "gb18030"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise HTTPException(status_code=400, detail="文档编码无法识别，请上传 txt/md/docx 或复制文本粘贴分析")


def _extract_candidates_from_text(db: Session, *, scope: str, text: str) -> MemoryExtractResponse:
    prompt = _get_memory_extraction_prompt(db, scope=scope, text=text[:20000])
    try:
        result = _parse_json_object(generate_text(prompt))
        candidates = []
        for item in result.get("memories", [])[:12]:
            content = str(item.get("content", "")).strip()
            if not content:
                continue
            candidates.append(MemoryExtractCandidate(
                scope=item.get("scope") or scope,
                category=normalize_category(item.get("category") or "other"),
                content=content[:1000],
                importance=max(1, min(5, int(item.get("importance", 3)))),
                confidence=max(0, min(1, float(item.get("confidence", 0.7)))),
                reason=str(item.get("reason", ""))[:300],
            ))
        return MemoryExtractResponse(memories=candidates)
    except Exception:
        return MemoryExtractResponse(memories=[])

@router.post("/extract-preview", response_model=MemoryExtractResponse)
def extract_memory_preview(
    payload: MemoryExtractRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MemoryExtractResponse:
    return _extract_candidates_from_text(db, scope=payload.scope, text=payload.text)


@router.post("/extract-upload-preview", response_model=MemoryExtractResponse)
async def extract_memory_upload_preview(
    scope: str = Form("speech"),
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MemoryExtractResponse:
    data = await file.read()
    text = _decode_uploaded_memory_file(file.filename or "", file.content_type, data)
    if not text.strip():
        raise HTTPException(status_code=400, detail="文档没有可分析的文本内容")
    return _extract_candidates_from_text(db, scope=scope, text=text)
