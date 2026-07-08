from __future__ import annotations

from typing import Any

import httpx
from fastapi import HTTPException
from google.genai import Client
from google.genai import errors as genai_errors

from app.core.config import settings
from app.schemas.admin import AIConfigTestPayload, AIConfigTestResult


def _normalize_url(base_url: str | None) -> str:
    if not base_url:
        return ""
    return base_url.rstrip("/")


def _mask_key(key: str | None) -> str | None:
    if not key:
        return None
    if len(key) <= 8:
        return "*" * len(key)
    return f"{key[:4]}***{key[-4:]}"


def _uses_gpt5_parameter_profile(model: str | None) -> bool:
    normalized = (model or "").strip().lower().replace("_", "-")
    return normalized.startswith("gpt-5") or normalized.startswith("gpt5")


def _openai_test_payload(model: str, messages: list[dict[str, str]], max_completion_tokens: int = 16) -> dict[str, Any]:
    payload: dict[str, Any] = {"model": model, "messages": messages}
    if _uses_gpt5_parameter_profile(model):
        payload["max_completion_tokens"] = max_completion_tokens
    else:
        payload["temperature"] = 0
        payload["max_tokens"] = max_completion_tokens
    return payload


def build_admin_ai_config_response(payload_like: Any) -> dict[str, Any]:
    return {
        "provider_type": getattr(payload_like, "provider_type", "google") or "google",
        "custom_base_url": getattr(payload_like, "custom_base_url", None),
        "custom_model": getattr(payload_like, "custom_model", None),
        "custom_api_key": getattr(payload_like, "custom_api_key", None),
        "is_paid_enabled": bool(getattr(payload_like, "is_paid_enabled", False)),
        "paid_base_url": getattr(payload_like, "paid_base_url", None),
        "paid_model": getattr(payload_like, "paid_model", None),
        "paid_api_key": getattr(payload_like, "paid_api_key", None),
        "video_provider_type": getattr(payload_like, "video_provider_type", "google") or "google",
        "video_base_url": getattr(payload_like, "video_base_url", None),
        "video_model": getattr(payload_like, "video_model", None),
        "video_api_key": getattr(payload_like, "video_api_key", None),
        "custom_api_key_masked": _mask_key(getattr(payload_like, "custom_api_key", None)),
        "paid_api_key_masked": _mask_key(getattr(payload_like, "paid_api_key", None)),
        "video_api_key_masked": _mask_key(getattr(payload_like, "video_api_key", None)),
    }


def _test_gemini(api_key: str | None, model: str | None) -> AIConfigTestResult:
    real_key = api_key or settings.gemini_api_key
    if not real_key:
        raise HTTPException(status_code=400, detail="缺少 Gemini API Key")
    real_model = model or "gemini-2.5-flash"
    client = Client(api_key=real_key)
    try:
        response = client.models.generate_content(model=real_model, contents="Reply with OK only.")
    except genai_errors.ClientError as exc:
        raise HTTPException(status_code=502, detail=f"Gemini 测试失败：{exc}") from exc
    text = getattr(response, "text", None) or ""
    return AIConfigTestResult(ok=True, message=f"Gemini 连通成功：{text[:120]}", provider="google", model=real_model)


def _test_openai_compatible(base_url: str | None, api_key: str | None, model: str | None) -> AIConfigTestResult:
    if not base_url:
        raise HTTPException(status_code=400, detail="缺少 Base URL")
    if not api_key:
        raise HTTPException(status_code=400, detail="缺少 API Key")
    if not model:
        raise HTTPException(status_code=400, detail="缺少 Model")

    url = f"{_normalize_url(base_url)}/chat/completions"
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    payload = _openai_test_payload(
        model,
        [{"role": "user", "content": "Reply with OK only."}],
        max_completion_tokens=16,
    )

    try:
        response = httpx.post(url, headers=headers, json=payload, timeout=30)
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        detail = exc.response.text[:400]
        raise HTTPException(status_code=502, detail=f"第三方接口测试失败：HTTP {exc.response.status_code} - {detail}") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"第三方接口连接失败：{exc}") from exc

    data = response.json()
    content = (
        data.get("choices", [{}])[0]
        .get("message", {})
        .get("content", "")
    )
    return AIConfigTestResult(ok=True, message=f"第三方接口连通成功：{str(content)[:120]}", provider="custom", model=model)


def _test_gemini_compatible(base_url: str | None, api_key: str | None, model: str | None) -> AIConfigTestResult:
    if not base_url:
        raise HTTPException(status_code=400, detail="缺少 Base URL")
    if not api_key:
        raise HTTPException(status_code=400, detail="缺少 API Key")
    if not model:
        raise HTTPException(status_code=400, detail="缺少 Model")

    client = Client(api_key=api_key, http_options={"base_url": _normalize_url(base_url)})
    try:
        response = client.models.generate_content(model=model, contents="Reply with OK only.")
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Gemini 兼容接口测试失败：{exc}") from exc

    text = getattr(response, "text", None) or ""
    return AIConfigTestResult(ok=True, message=f"Gemini 兼容接口连通成功：{text[:120]}", provider="custom", model=model)



def test_ai_config(payload: AIConfigTestPayload) -> AIConfigTestResult:
    if payload.target == "paid":
        return _test_openai_compatible(payload.paid_base_url, payload.paid_api_key, payload.paid_model)
    if payload.target == "video":
        if payload.video_provider_type == "google":
            return _test_gemini(payload.video_api_key, payload.video_model)
        try:
            return _test_gemini_compatible(payload.video_base_url, payload.video_api_key, payload.video_model)
        except HTTPException:
            return _test_openai_compatible(payload.video_base_url, payload.video_api_key, payload.video_model)
    if payload.provider_type == "google":
        return _test_gemini(payload.custom_api_key, payload.custom_model)
    return _test_openai_compatible(payload.custom_base_url, payload.custom_api_key, payload.custom_model)
