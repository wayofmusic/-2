from __future__ import annotations

import base64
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


def _chat_via_openai_compatible(base_url: str, api_key: str, model: str, system_instruction: str, messages: list[dict], user_message: str) -> str:
    payload_messages = _build_chat_messages(system_instruction, messages, user_message)

    try:
        response = httpx.post(
            f"{_normalize_base_url(base_url)}/chat/completions",
            headers={'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'},
            json={'model': model, 'messages': payload_messages, 'temperature': 0.7},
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
            json={'model': model, 'messages': payload_messages, 'temperature': 0.7, 'stream': True},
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
            json={
                'model': model,
                'messages': [{'role': 'user', 'content': prompt}],
                'temperature': 0.7,
            },
            timeout=120,
        )
        response.raise_for_status()
    except Exception as exc:
        _raise_openai_http_error(exc)

    data = response.json()
    text = _extract_openai_content(data)
    if not text:
        raise HTTPException(status_code=502, detail='第三方接口返回空响应')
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
    payload = {
        'model': model,
        'messages': [{
            'role': 'user',
            'content': [
                {'type': 'text', 'text': prompt},
                {'type': 'file_url', 'file_url': {'url': data_url}},
            ],
        }],
        'temperature': 0.3,
    }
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


def generate_chat_reply_stream(system_instruction: str, messages: list[dict], user_message: str, model: str = 'gemini-2.5-flash'):
    provider = _current_provider_choice(for_finalize=False)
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
        yield from _iter_openai_stream_text(
            provider['base_url'],
            provider['api_key'],
            provider['model'],
            [{'role': 'user', 'content': prompt}],
        )
        return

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
    if provider['kind'] == 'openai_compatible':
        return _text_via_openai_compatible(provider['base_url'], provider['api_key'], provider['model'], prompt)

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
        except Exception as exc:
            _raise_ai_http_error(exc)
        text = getattr(response, 'text', None)
        if not text:
            raise HTTPException(status_code=502, detail='Gemini returned empty response')
        return text
    finally:
        try:
            tmp_path.unlink(missing_ok=True)
        except Exception:
            pass


async def analyze_media(prompt: str, upload: UploadFile, model: str = 'gemini-2.5-pro') -> str:
    file_bytes = await upload.read()
    mime_type = _guess_mime_type(upload, upload.filename)
    return analyze_media_bytes(prompt, file_bytes, filename=upload.filename, mime_type=mime_type, model=model)
