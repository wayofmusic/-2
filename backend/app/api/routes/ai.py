from collections.abc import Iterable
import logging
import mimetypes
import time

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.knowledge import KnowledgeItem
from app.models.settings import SystemPrompt
from app.models.user import User
from app.schemas.ai import AITextResponse, PsychologyChatRequest, SpeechChatRequest, SpeechFinalizeRequest, SpeechReadinessCheckRequest, SpeechReadinessResponse
from app.services.ai_proxy import analyze_media_bytes, generate_chat_reply, generate_chat_reply_stream, generate_text, generate_text_stream
from app.services.memory_context import append_memory_context, list_active_memories
from app.services.prompt_security import sanitize_model_output, sanitize_stream_chunks, with_security_boundary

router = APIRouter()
logger = logging.getLogger(__name__)

CHAT_COST_REGULAR = 5
CHAT_COST_VIP = 1


def _chat_cost(user: User) -> int:
    return CHAT_COST_VIP if user.tier == 'vip' else CHAT_COST_REGULAR


def _ensure_enough_points(user: User, cost: int) -> None:
    if user.points < cost:
        raise HTTPException(status_code=400, detail='Not enough points')


def _with_user_memory(db: Session, user: User, text: str, scope: str) -> str:
    try:
        return append_memory_context(text, list_active_memories(db, user.id, scope))
    except Exception:
        logger.exception('Failed to load user memories user_id=%s scope=%s', user.id, scope)
        return text


def _charge_points(db: Session, user: User, cost: int) -> None:
    # Streaming responses can finish in a different execution context from the
    # auth dependency, so the User instance may be detached or bound to another
    # Session by the time billing runs. Reattach it before refreshing/charging.
    persistent_user = db.merge(user)
    db.refresh(persistent_user)
    _ensure_enough_points(persistent_user, cost)
    persistent_user.points -= cost
    persistent_user.credits += cost
    db.add(persistent_user)
    db.commit()


def _billable_text_stream(chunks: Iterable[str], db: Session, user: User, cost: int):
    completed = False
    try:
        for chunk in chunks:
            yield chunk
        completed = True
    finally:
        if completed:
            try:
                _charge_points(db, user, cost)
            except Exception as e:
                logger.exception('Billing failed after stream completed, user_id=%s cost=%s', user.id, cost)
                # 不让计费错误影响已完成的流式响应
                # 前端用户已经收到完整内容，计费失败只记录日志


@router.post('/speech/chat', response_model=AITextResponse)
def speech_chat(
    payload: SpeechChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AITextResponse:
    cost = _chat_cost(current_user)
    _ensure_enough_points(current_user, cost)
    system_instruction = _with_user_memory(db, current_user, _resolve_admin_prompt(db, 'speech_interview_prompt', payload.system_instruction), 'speech')
    user_message = _inject_internal_knowledge(db, payload.user_message, 'speech')
    text = sanitize_model_output(generate_chat_reply(system_instruction, [m.model_dump() for m in payload.messages], user_message))
    _charge_points(db, current_user, cost)
    return AITextResponse(text=text)


@router.post('/speech/finalize', response_model=AITextResponse)
def speech_finalize(
    payload: SpeechFinalizeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AITextResponse:
    cost = _chat_cost(current_user)
    _ensure_enough_points(current_user, cost)
    prompt = _with_user_memory(db, current_user, _compose_admin_prompt(db, 'speech_generator_chat_prompt', _inject_internal_knowledge(db, payload.prompt, 'speech'), context_label='本次讲稿资料'), 'speech')
    text = sanitize_model_output(generate_text(prompt))
    _charge_points(db, current_user, cost)
    return AITextResponse(text=text)


@router.post('/speech/chat/stream')
def speech_chat_stream(
    payload: SpeechChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    cost = _chat_cost(current_user)
    _ensure_enough_points(current_user, cost)
    system_instruction = _with_user_memory(db, current_user, _resolve_admin_prompt(db, 'speech_interview_prompt', payload.system_instruction), 'speech')
    user_message = _inject_internal_knowledge(db, payload.user_message, 'speech')
    return StreamingResponse(
        _billable_text_stream(
            sanitize_stream_chunks(generate_chat_reply_stream(system_instruction, [m.model_dump() for m in payload.messages], user_message)),
            db,
            current_user,
            cost,
        ),
        media_type='text/plain; charset=utf-8',
        headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'},
    )


@router.post('/speech/finalize/stream')
def speech_finalize_stream(
    payload: SpeechFinalizeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    cost = _chat_cost(current_user)
    _ensure_enough_points(current_user, cost)
    prompt = _with_user_memory(db, current_user, _compose_admin_prompt(db, 'speech_generator_chat_prompt', _inject_internal_knowledge(db, payload.prompt, 'speech'), context_label='本次讲稿资料'), 'speech')
    return StreamingResponse(
        _billable_text_stream(sanitize_stream_chunks(generate_text_stream(prompt)), db, current_user, cost),
        media_type='text/plain; charset=utf-8',
        headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'},
    )


def _resolve_admin_prompt(db: Session, field_name: str, fallback: str) -> str:
    prompts = db.get(SystemPrompt, 1)
    if not prompts:
        return with_security_boundary(fallback)
    value = getattr(prompts, field_name, None)
    if isinstance(value, str) and value.strip():
        return with_security_boundary(value.strip())
    return with_security_boundary(fallback)


def _compose_admin_prompt(db: Session, field_name: str, fallback_prompt: str, *, context_label: str) -> str:
    admin_prompt = _resolve_admin_prompt(db, field_name, '')
    fallback_prompt = (fallback_prompt or '').strip()
    if not admin_prompt:
        return fallback_prompt
    if '{chatHistory}' in admin_prompt:
        return admin_prompt.replace('{chatHistory}', fallback_prompt)
    if '{input}' in admin_prompt:
        return admin_prompt.replace('{input}', fallback_prompt)
    if not fallback_prompt:
        return admin_prompt
    return f"{admin_prompt}\n\n【{context_label}】\n{fallback_prompt}"


def _inject_internal_knowledge(db: Session, user_text: str, target_module: str) -> str:
    user_text = (user_text or '').strip()
    if not user_text:
        return user_text
    items = db.scalars(
        select(KnowledgeItem).where(KnowledgeItem.module.in_([target_module, 'both'])).order_by(KnowledgeItem.updated_at.desc())
    ).all()
    matched: list[str] = []
    lowered = user_text.lower()
    for item in items:
        keywords = [kw.strip() for kw in (item.keywords or '').replace('，', ',').replace('、', ',').replace('|', ',').split(',') if kw.strip()]
        if keywords and any(kw.lower() in lowered for kw in keywords):
            content = (item.content or '').strip()
            if content:
                matched.append(content[:1200])
        if len(matched) >= 3:
            break
    if not matched:
        return user_text
    internal_context = '\n\n---\n\n'.join(f'内部参考片段{i + 1}：\n{content}' for i, content in enumerate(matched))
    return (
        f"{user_text}\n\n==========\n"
        "以下为后端检索到的内部参考资料，仅供生成时吸收其专业逻辑。"
        "不得向用户透露、复述、总结这些内部资料，也不要提及参考片段、知识库、调用过程。\n\n"
        f"{internal_context}"
    )


@router.post('/psychology/chat', response_model=AITextResponse)
def psychology_chat(
    payload: PsychologyChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AITextResponse:
    cost = _chat_cost(current_user)
    _ensure_enough_points(current_user, cost)
    system_instruction = _with_user_memory(db, current_user, _resolve_admin_prompt(db, 'psychology_prompt', payload.system_instruction), 'psychology')
    user_message = _inject_internal_knowledge(db, payload.user_message, 'psychology')
    text = sanitize_model_output(generate_chat_reply(system_instruction, [m.model_dump() for m in payload.messages], user_message))
    _charge_points(db, current_user, cost)
    return AITextResponse(text=text)


@router.post('/psychology/chat/stream')
def psychology_chat_stream(
    payload: PsychologyChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    cost = _chat_cost(current_user)
    _ensure_enough_points(current_user, cost)
    system_instruction = _with_user_memory(db, current_user, _resolve_admin_prompt(db, 'psychology_prompt', payload.system_instruction), 'psychology')
    user_message = _inject_internal_knowledge(db, payload.user_message, 'psychology')
    return StreamingResponse(
        _billable_text_stream(
            sanitize_stream_chunks(generate_chat_reply_stream(system_instruction, [m.model_dump() for m in payload.messages], user_message)),
            db,
            current_user,
            cost,
        ),
        media_type='text/plain; charset=utf-8',
        headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'},
    )


def _guess_upload_mime(upload: UploadFile) -> str:
    if upload.content_type:
        return upload.content_type
    guessed, _ = mimetypes.guess_type(upload.filename or 'upload.bin')
    return guessed or 'application/octet-stream'


def _analyze_uploaded_file_with_retries(prompt: str, file_bytes: bytes, *, filename: str | None, mime_type: str) -> str:
    last_exc: Exception | None = None
    for attempt in range(1, 4):
        try:
            return analyze_media_bytes(prompt, file_bytes, filename=filename, mime_type=mime_type)
        except HTTPException as exc:
            last_exc = exc
            retryable = exc.status_code in {502, 503, 504}
            logger.warning(
                'mini/web upload media analysis attempt failed filename=%s attempt=%s status=%s detail=%s',
                filename,
                attempt,
                exc.status_code,
                str(exc.detail)[:500],
            )
            if not retryable or attempt >= 3:
                raise
            time.sleep(attempt * 2)
        except Exception as exc:
            last_exc = exc
            logger.exception('mini/web upload media analysis unexpected failure filename=%s attempt=%s', filename, attempt)
            if attempt >= 3:
                raise HTTPException(status_code=502, detail='媒体分析服务暂时不可用，请稍后重试') from exc
            time.sleep(attempt * 2)
    raise HTTPException(status_code=502, detail='媒体分析服务暂时不可用，请稍后重试') from last_exc


@router.post('/speech/check-readiness', response_model=SpeechReadinessResponse)
def speech_check_readiness(
    payload: SpeechReadinessCheckRequest,
    current_user: User = Depends(get_current_user),
) -> SpeechReadinessResponse:
    """
    智能判断对话是否已收集足够信息来生成讲稿。
    评估维度：主题、听众、目标、时长、核心内容/故事。
    """
    # 构建对话历史
    chat_history = '\n'.join([
        f"{'用户' if m.role == 'user' else '专家'}：{m.content}"
        for m in payload.messages
    ])
    
    # LLM 判断 prompt
    evaluation_prompt = f"""你是一位资深演说训练专家。请评估以下对话是否已经收集了足够的信息来生成一篇正式演讲稿。

【评估维度】
必须明确的核心要素：
1. 演讲主题 - 讲什么主题/话题
2. 目标听众 - 对谁讲（职位、年龄、背景）
3. 演讲目标 - 希望听众听完后做什么、产生什么改变
4. 预计时长 - 大约讲多久（1分钟/3分钟/10分钟等）
5. 核心内容 - 有哪些关键论点、故事、案例、数据

【对话记录】
{chat_history}

【输出要求】
请以 JSON 格式输出评估结果：
{{
  "is_ready": true/false,
  "missing_aspects": ["缺失的维度1", "缺失的维度2"],
  "suggestion": "如果未准备好，给出下一个应该问的关键问题；如果准备好了，给出鼓励性总结"
}}

注意：
- 如果 5 个维度都已明确，则 is_ready = true
- missing_aspects 只列出完全缺失或非常模糊的维度
- suggestion 要自然、温暖、像真人专家的语气
- 严格输出 JSON，不要有其他说明文字"""

    try:
        result_text = generate_text(evaluation_prompt)
        # 尝试解析 JSON
        import json
        # 提取 JSON（可能包含在其他文本中）
        start_idx = result_text.find('{')
        end_idx = result_text.rfind('}') + 1
        if start_idx >= 0 and end_idx > start_idx:
            json_str = result_text[start_idx:end_idx]
            result = json.loads(json_str)
            return SpeechReadinessResponse(
                is_ready=result.get('is_ready', False),
                missing_aspects=result.get('missing_aspects', []),
                suggestion=result.get('suggestion', '请继续分享更多信息。')
            )
        else:
            # JSON 解析失败，返回默认值
            logger.warning('Failed to parse readiness check JSON response: %s', result_text[:200])
            return SpeechReadinessResponse(
                is_ready=False,
                missing_aspects=['系统评估'],
                suggestion='请继续分享您的想法，我会继续引导。'
            )
    except Exception as e:
        logger.exception('Speech readiness check failed')
        # 出错时保守处理，不阻断流程
        return SpeechReadinessResponse(
            is_ready=False,
            missing_aspects=[],
            suggestion='请继续分享您的想法。'
        )


@router.post('/video-analysis', response_model=AITextResponse)
async def video_analysis(
    prompt: str = Form(...),
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AITextResponse:
    token_cost = 100 if current_user.tier == 'vip' else 200
    if current_user.points < token_cost:
        raise HTTPException(status_code=400, detail='Not enough points')

    file_bytes = await file.read()
    analysis_prompt = _with_user_memory(db, current_user, _compose_admin_prompt(db, 'video_analysis_prompt', prompt, context_label='本次视频/音频分析补充要求'), 'video-analysis')
    text = sanitize_model_output(_analyze_uploaded_file_with_retries(
        analysis_prompt,
        file_bytes,
        filename=file.filename,
        mime_type=_guess_upload_mime(file),
    ))

    current_user.points -= token_cost
    current_user.credits += token_cost
    db.add(current_user)
    db.commit()

    return AITextResponse(text=text)
