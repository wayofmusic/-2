from __future__ import annotations

import base64
import json
import logging
import mimetypes
from pathlib import Path
import tempfile
from typing import Any

import httpx
from fastapi import HTTPException, UploadFile
from google.genai import Client
from google.genai import errors as genai_errors
from google.genai import types as genai_types

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.settings import AIProviderConfig
from app.services.web_search import build_search_query, format_search_context, should_use_web_search, web_search

logger = logging.getLogger(__name__)


def get_client(api_key: str | None = None, base_url: str | None = None) -> Client:
    real_key = api_key or settings.gemini_api_key
    if not real_key:
        raise HTTPException(status_code=503, detail='GEMINI_API_KEY is not configured on the server')
    http_options = {'base_url': base_url.rstrip('/')} if base_url else None
    return Client(api_key=real_key, http_options=http_options)


def _normalize_role(role: str) -> str:
    if role == 'model':
        return 'assistant'
    return role


def _raise_ai_http_error(exc: Exception) -> None:
    message = str(exc)
    if isinstance(exc, genai_errors.ClientError):
        if 'RESOURCE_EXHAUSTED' in message or 'monthly spending cap' in message:
            raise HTTPException(status_code=503, detail='Gemini 额度已用尽：当前项目已超过月度消费上限，请到 AI Studio 提升 spend cap。') from exc
        if 'API key not valid' in message or 'API_KEY_INVALID' in message or 'PERMISSION_DENIED' in message:
            raise HTTPException(status_code=503, detail='Gemini API Key 无效或无权限，请检查后端 GEMINI_API_KEY。') from exc
        raise HTTPException(status_code=502, detail=f'Gemini 请求失败：{message}') from exc
    raise HTTPException(status_code=502, detail=f'AI 服务异常：{message}') from exc


def _raise_openai_http_error(exc: Exception) -> None:
    if isinstance(exc, httpx.HTTPStatusError):
        detail = exc.response.text[:400]
        raise HTTPException(status_code=502, detail=f'第三方接口请求失败：HTTP {exc.response.status_code} - {detail}') from exc
    if isinstance(exc, httpx.HTTPError):
        raise HTTPException(status_code=502, detail=f'第三方接口连接失败：{exc}') from exc
    raise HTTPException(status_code=502, detail=f'第三方接口异常：{exc}') from exc


def _load_ai_config() -> AIProviderConfig | None:
    db = SessionLocal()
    try:
        return db.get(AIProviderConfig, 1)
    finally:
        db.close()


def _normalize_base_url(base_url: str) -> str:
    return base_url.rstrip('/')


def _guess_mime_type(upload: UploadFile, filename: str | None = None) -> str:
    if upload.content_type:
        return upload.content_type
    guessed, _ = mimetypes.guess_type(filename or upload.filename or 'upload.bin')
    return guessed or 'application/octet-stream'


def _extract_openai_content(data: dict[str, Any]) -> str | None:
    content = data.get('choices', [{}])[0].get('message', {}).get('content')
    if isinstance(content, str) and content.strip():
        return content
    if isinstance(content, list):
        texts = [part.get('text', '') for part in content if isinstance(part, dict) and isinstance(part.get('text'), str)]
        joined = ''.join(texts).strip()
        if joined:
            return joined
    reasoning = data.get('choices', [{}])[0].get('message', {}).get('reasoning_content')
    if isinstance(reasoning, str) and reasoning.strip():
        return reasoning
    return None


def _build_chat_messages(system_instruction: str, messages: list[dict], user_message: str) -> list[dict[str, str]]:
    payload_messages: list[dict[str, str]] = []
    if system_instruction.strip():
        payload_messages.append({'role': 'system', 'content': system_instruction})
    for message in messages:
        payload_messages.append({'role': _normalize_role(message['role']), 'content': message['content']})
    payload_messages.append({'role': 'user', 'content': user_message})
    return payload_messages


def _uses_gpt5_parameter_profile(model: str | None) -> bool:
    """GPT-5/GPT-5.5 compatible endpoints reject several legacy chat params.

    Keep DeepSeek/Gemini-compatible custom providers on the old parameter set,
    but for GPT-5.x paid generation avoid `temperature`/`max_tokens` and use
    `max_completion_tokens` when a cap is needed.
    """
    normalized = (model or '').strip().lower().replace('_', '-')
    return normalized.startswith('gpt-5') or normalized.startswith('gpt5')


def _openai_chat_payload(
    *,
    model: str,
    messages: list[dict[str, Any]],
    temperature: float | None = 0.7,
    stream: bool = False,
    max_completion_tokens: int | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {'model': model, 'messages': messages}
    if stream:
        payload['stream'] = True
    if _uses_gpt5_parameter_profile(model):
        if max_completion_tokens is not None:
            payload['max_completion_tokens'] = max_completion_tokens
        return payload
    if temperature is not None:
        payload['temperature'] = temperature
    if max_completion_tokens is not None:
        payload['max_tokens'] = max_completion_tokens
    return payload


def _chat_via_openai_compatible(base_url: str, api_key: str, model: str, system_instruction: str, messages: list[dict], user_message: str) -> str:
    payload_messages = _build_chat_messages(system_instruction, messages, user_message)

    try:
        response = httpx.post(
            f"{_normalize_base_url(base_url)}/chat/completions",
            headers={'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'},
            json=_openai_chat_payload(model=model, messages=payload_messages, temperature=0.7),
            timeout=60,
        )
        response.raise_for_status()
    except Exception as exc:
        _raise_openai_http_error(exc)

    data = response.json()
    text = _extract_openai_content(data)
    if not text:
        raise HTTPException(status_code=502, detail='第三方接口返回空响应')
    return str(text)


def _iter_openai_stream_text(base_url: str, api_key: str, model: str, payload_messages: list[dict[str, str]]):
    try:
        with httpx.stream(
            'POST',
            f"{_normalize_base_url(base_url)}/chat/completions",
            headers={'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'},
            json=_openai_chat_payload(model=model, messages=payload_messages, temperature=0.7, stream=True),
            timeout=120,
        ) as response:
            response.raise_for_status()
            for line in response.iter_lines():
                if not line:
                    continue
                if line.startswith('data:'):
                    line = line[5:].strip()
                if line == '[DONE]':
                    break
                try:
                    import json
                    data = json.loads(line)
                except Exception:
                    continue
                choice = (data.get('choices') or [{}])[0]
                delta = choice.get('delta') or {}
                content = delta.get('content')
                if isinstance(content, str) and content:
                    yield content
    except Exception as exc:
        _raise_openai_http_error(exc)


def _text_via_openai_compatible(base_url: str, api_key: str, model: str, prompt: str) -> str:
    try:
        response = httpx.post(
            f"{_normalize_base_url(base_url)}/chat/completions",
            headers={'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'},
            json=_openai_chat_payload(
                model=model,
                messages=[{'role': 'user', 'content': prompt}],
                temperature=0.7,
            ),
            timeout=120,
        )
        response.raise_for_status()
    except Exception as exc:
        _raise_openai_http_error(exc)

    # Check if response has content before parsing
    if not response.content:
        logger.error(f"Empty response from {base_url}, status: {response.status_code}, headers: {response.headers}")
        raise HTTPException(status_code=502, detail='AI服务返回空响应，请稍后重试')
    
    try:
        data = response.json()
    except Exception as e:
        logger.error(f"Failed to parse JSON from {base_url}, status: {response.status_code}, content: {response.text[:500]}")
        raise HTTPException(status_code=502, detail=f'AI服务返回无效响应: {str(e)}')
    
    text = _extract_openai_content(data)
    if not text:
        logger.error(f"No content extracted from response, data: {data}")
        raise HTTPException(status_code=502, detail='AI服务返回空内容，请稍后重试')
    return str(text)


def _current_provider_choice(for_finalize: bool = False) -> dict[str, Any]:
    config = _load_ai_config()
    if not config:
        return {'kind': 'google', 'model': 'gemini-2.5-pro' if for_finalize else 'gemini-2.5-flash'}

    if for_finalize and config.is_paid_enabled and config.paid_base_url and config.paid_model and config.paid_api_key:
        return {
            'kind': 'openai_compatible',
            'base_url': config.paid_base_url,
            'model': config.paid_model,
            'api_key': config.paid_api_key,
        }

    if config.provider_type == 'custom' and config.custom_base_url and config.custom_model and config.custom_api_key:
        return {
            'kind': 'openai_compatible',
            'base_url': config.custom_base_url,
            'model': config.custom_model,
            'api_key': config.custom_api_key,
        }

    return {'kind': 'google', 'model': 'gemini-2.5-pro' if for_finalize else 'gemini-2.5-flash'}


def _current_video_provider_choice() -> dict[str, Any]:
    config = _load_ai_config()
    if not config:
        return {'kind': 'google', 'model': 'gemini-2.5-pro'}

    if config.video_provider_type == 'custom' and config.video_base_url and config.video_model and config.video_api_key:
        return {
            'kind': 'custom',
            'base_url': config.video_base_url,
            'model': config.video_model,
            'api_key': config.video_api_key,
        }

    if config.video_model and config.video_api_key:
        return {'kind': 'google', 'model': config.video_model, 'api_key': config.video_api_key}

    return {'kind': 'google', 'model': 'gemini-2.5-pro'}


def _text_via_openai_multimodal(base_url: str, api_key: str, model: str, prompt: str, file_bytes: bytes, mime_type: str) -> str:
    data_url = f'data:{mime_type};base64,{base64.b64encode(file_bytes).decode("ascii")}'
    payload = _openai_chat_payload(
        model=model,
        messages=[{
            'role': 'user',
            'content': [
                {'type': 'text', 'text': prompt},
                {'type': 'file_url', 'file_url': {'url': data_url}},
            ],
        }],
        temperature=0.3,
    )
    try:
        response = httpx.post(
            f"{_normalize_base_url(base_url)}/chat/completions",
            headers={'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'},
            json=payload,
            timeout=180,
        )
        response.raise_for_status()
    except Exception as exc:
        _raise_openai_http_error(exc)

    data = response.json()
    text = _extract_openai_content(data)
    if not text:
        raise HTTPException(status_code=502, detail='第三方多模态接口返回空响应')
    return str(text)


def _extract_json_object(text: str) -> dict[str, Any]:
    match = None
    try:
        return json.loads(text)
    except Exception:
        match = __import__('re').search(r'\{.*\}', text or '', flags=__import__('re').S)
    if not match:
        return {}
    try:
        return json.loads(match.group(0))
    except Exception:
        return {}


def _search_decision_prompt(user_message: str) -> str:
    return (
        '你是一个联网搜索工具调度器。请判断回答用户问题前是否需要调用 web_search 工具。\n'
        '需要搜索的情况：用户询问最新/当前/今天/近期/新闻/政策/价格/行情/版本/官网/外部事实，或明确要求搜索/联网。\n'
        '不需要搜索的情况：纯写作润色、常识解释、情绪陪伴、基于已有对话的建议。\n'
        '只输出 JSON，不要解释。格式：{"use_search": true|false, "query": "用于搜索的关键词"}\n'
        f'用户问题：{user_message}'
    )


def _decide_search_with_openai(provider: dict[str, Any], user_message: str) -> dict[str, Any]:
    response = httpx.post(
        f"{_normalize_base_url(provider['base_url'])}/chat/completions",
        headers={'Authorization': f"Bearer {provider['api_key']}", 'Content-Type': 'application/json'},
        json=_openai_chat_payload(
            model=provider['model'],
            messages=[{'role': 'user', 'content': _search_decision_prompt(user_message)}],
            temperature=0,
            stream=False,
        ),
        timeout=25,
    )
    response.raise_for_status()
    text = _extract_openai_content(response.json()) or ''
    return _extract_json_object(text)


def _decide_search_with_google(provider: dict[str, Any], user_message: str) -> dict[str, Any]:
    client = get_client(provider.get('api_key'))
    response = client.models.generate_content(
        model=provider.get('model', 'gemini-2.5-flash'),
        contents=_search_decision_prompt(user_message),
    )
    return _extract_json_object(getattr(response, 'text', '') or '')


def _decide_web_search(provider: dict[str, Any], user_message: str) -> dict[str, Any]:
    try:
        decision = _decide_search_with_openai(provider, user_message) if provider['kind'] == 'openai_compatible' else _decide_search_with_google(provider, user_message)
        use_search = bool(decision.get('use_search'))
        query = str(decision.get('query') or build_search_query(user_message)).strip()
        return {'use_search': use_search, 'query': query}
    except Exception:
        return {'use_search': should_use_web_search(user_message), 'query': build_search_query(user_message)}


def _enrich_with_model_directed_web_search(system_instruction: str, user_message: str, provider: dict[str, Any]) -> str:
    decision = _decide_web_search(provider, user_message)
    if not decision.get('use_search'):
        return system_instruction
    query = str(decision.get('query') or build_search_query(user_message))
    results = web_search(query)
    context = format_search_context(results, query)
    if not context:
        context = '## 联网搜索状态\n大模型判断需要调用 web_search 工具，但搜索服务暂时没有拿到可用结果。若问题依赖最新信息，请在回答中提示用户可能需要核对最新来源。'
    return system_instruction + '\n\n' + context


def generate_chat_reply_stream(system_instruction: str, messages: list[dict], user_message: str, model: str = 'gemini-2.5-flash'):
    provider = _current_provider_choice(for_finalize=False)
    system_instruction = _enrich_with_model_directed_web_search(system_instruction, user_message, provider)
    if provider['kind'] == 'openai_compatible':
        yield from _iter_openai_stream_text(
            provider['base_url'],
            provider['api_key'],
            provider['model'],
            _build_chat_messages(system_instruction, messages, user_message),
        )
        return

    client = get_client()
    contents = []
    for message in messages:
        role = 'model' if message['role'] in {'assistant', 'model'} else message['role']
        contents.append(genai_types.Content(role=role, parts=[genai_types.Part(text=message['content'])]))
    contents.append(genai_types.Content(role='user', parts=[genai_types.Part(text=user_message)]))
    try:
        response_stream = client.models.generate_content_stream(
            model=provider.get('model', model),
            contents=contents,
            config=genai_types.GenerateContentConfig(system_instruction=system_instruction),
        )
        for chunk in response_stream:
            text = getattr(chunk, 'text', None)
            if text:
                yield text
    except Exception as exc:
        _raise_ai_http_error(exc)


def generate_text_stream(prompt: str, model: str = 'gemini-2.5-pro'):
    provider = _current_provider_choice(for_finalize=True)
    if provider['kind'] == 'openai_compatible':
        try:
            yield from _iter_openai_stream_text(
                provider['base_url'],
                provider['api_key'],
                provider['model'],
                [{'role': 'user', 'content': prompt}],
            )
            return
        except Exception as exc:
            logger.warning("Primary streaming provider failed (%s): %s", provider.get('base_url'), exc)
            config = _load_ai_config()
            if config and config.custom_base_url and config.custom_model and config.custom_api_key:
                logger.warning("Falling back to custom streaming provider: %s", config.custom_base_url)
                yield from _iter_openai_stream_text(
                    config.custom_base_url,
                    config.custom_api_key,
                    config.custom_model,
                    [{'role': 'user', 'content': prompt}],
                )
                return
            raise

    client = get_client()
    try:
        response_stream = client.models.generate_content_stream(model=provider.get('model', model), contents=prompt)
        for chunk in response_stream:
            text = getattr(chunk, 'text', None)
            if text:
                yield text
    except Exception as exc:
        _raise_ai_http_error(exc)


def generate_chat_reply(system_instruction: str, messages: list[dict], user_message: str, model: str = 'gemini-2.5-flash') -> str:
    provider = _current_provider_choice(for_finalize=False)
    system_instruction = _enrich_with_model_directed_web_search(system_instruction, user_message, provider)
    if provider['kind'] == 'openai_compatible':
        return _chat_via_openai_compatible(
            provider['base_url'],
            provider['api_key'],
            provider['model'],
            system_instruction,
            messages,
            user_message,
        )

    client = get_client()
    contents = []
    for message in messages:
        role = 'model' if message['role'] in {'assistant', 'model'} else message['role']
        contents.append(genai_types.Content(role=role, parts=[genai_types.Part(text=message['content'])]))
    contents.append(genai_types.Content(role='user', parts=[genai_types.Part(text=user_message)]))
    try:
        response = client.models.generate_content(
            model=provider.get('model', model),
            contents=contents,
            config=genai_types.GenerateContentConfig(system_instruction=system_instruction),
        )
    except Exception as exc:
        _raise_ai_http_error(exc)
    text = getattr(response, 'text', None)
    if not text:
        raise HTTPException(status_code=502, detail='Gemini returned empty response')
    return text


def generate_text(prompt: str, model: str = 'gemini-2.5-pro') -> str:
    provider = _current_provider_choice(for_finalize=True)
    
    # Try primary provider (paid endpoint if enabled)
    if provider['kind'] == 'openai_compatible':
        try:
            return _text_via_openai_compatible(provider['base_url'], provider['api_key'], provider['model'], prompt)
        except Exception as exc:
            logger.warning(f"Primary provider failed ({provider['base_url']}): {exc}")
            
            # Fallback: try to get custom provider (DeepSeek)
            config = _load_ai_config()
            if config and config.custom_base_url and config.custom_model and config.custom_api_key:
                logger.warning(f"Falling back to custom provider: {config.custom_base_url}")
                try:
                    return _text_via_openai_compatible(config.custom_base_url, config.custom_api_key, config.custom_model, prompt)
                except Exception as fallback_exc:
                    logger.error(f"Fallback provider also failed: {fallback_exc}")
                    raise HTTPException(status_code=502, detail=f'主端点和备用端点均失败: {str(exc)[:100]}')
            else:
                # No fallback available, raise original error
                raise

    # Google Gemini provider
    client = get_client()
    try:
        response = client.models.generate_content(model=provider.get('model', model), contents=prompt)
    except Exception as exc:
        _raise_ai_http_error(exc)
    text = getattr(response, 'text', None)
    if not text:
        raise HTTPException(status_code=502, detail='Gemini returned empty response')
    return text


def analyze_media_bytes(prompt: str, file_bytes: bytes, *, filename: str | None = None, mime_type: str = 'application/octet-stream', model: str = 'gemini-2.5-pro') -> str:
    provider = _current_video_provider_choice()
    suffix = Path(filename or 'upload.bin').suffix or '.bin'

    if provider['kind'] == 'custom':
        try:
            client = get_client(provider['api_key'], provider['base_url'])
            response = client.models.generate_content(
                model=provider['model'],
                contents=[prompt, genai_types.Part.from_bytes(data=file_bytes, mime_type=mime_type)],
            )
            text = getattr(response, 'text', None)
            if not text:
                raise HTTPException(status_code=502, detail='Gemini compatible endpoint returned empty response')
            return text
        except Exception:
            return _text_via_openai_multimodal(provider['base_url'], provider['api_key'], provider['model'], prompt, file_bytes, mime_type)

    client = get_client(provider.get('api_key'))
    try:
        response = client.models.generate_content(
            model=provider.get('model', model),
            contents=[prompt, genai_types.Part.from_bytes(data=file_bytes, mime_type=mime_type)],
        )
    except Exception as inline_exc:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(file_bytes)
            tmp_path = Path(tmp.name)
        try:
            try:
                uploaded = client.files.upload(file=str(tmp_path))
                response = client.models.generate_content(
                    model=provider.get('model', model),
                    contents=[prompt, genai_types.Part.from_uri(file_uri=uploaded.uri, mime_type=uploaded.mime_type)],
                )
            except Exception as upload_exc:
                _raise_ai_http_error(upload_exc if upload_exc else inline_exc)
        finally:
            try:
                tmp_path.unlink(missing_ok=True)
            except Exception:
                pass
    text = getattr(response, 'text', None)
    if not text:
        raise HTTPException(status_code=502, detail='Gemini returned empty response')
    return text


async def analyze_media(prompt: str, upload: UploadFile, model: str = 'gemini-2.5-pro') -> str:
    file_bytes = await upload.read()
    mime_type = _guess_mime_type(upload, upload.filename)
    return analyze_media_bytes(prompt, file_bytes, filename=upload.filename, mime_type=mime_type, model=model)
