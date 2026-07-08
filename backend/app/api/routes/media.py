from __future__ import annotations

import logging
import time
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.db.session import get_db
from app.models.media import MediaUpload
from app.models.settings import SystemPrompt
from app.models.user import User
from app.schemas.ai import AITextResponse
from app.schemas.media import (
    MediaAnalysisRequest,
    MediaUploadCompleteRequest,
    MediaUploadInitRequest,
    MediaUploadInitResponse,
    MediaUploadPublic,
)
from app.services.ai_proxy import analyze_media_bytes
from app.services.prompt_security import sanitize_model_output, with_security_boundary
from app.services.object_storage import ObjectStorageService

router = APIRouter()
logger = logging.getLogger(__name__)

ALLOWED_MEDIA_TYPES = {
    "video/mp4",
    "video/quicktime",
    "audio/mpeg",
    "audio/wav",
    "audio/x-wav",
}
MAX_MEDIA_BYTES = 220 * 1024 * 1024


@router.post("/uploads/init", response_model=MediaUploadInitResponse)
def init_upload(
    payload: MediaUploadInitRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MediaUploadInitResponse:
    ObjectStorageService.ensure_ready()
    if payload.mime_type not in ALLOWED_MEDIA_TYPES:
        raise HTTPException(status_code=400, detail="暂仅支持 MP4、MOV、MP3、WAV 文件")
    if payload.size_bytes > MAX_MEDIA_BYTES:
        raise HTTPException(status_code=400, detail="单次文件大小不能超过 220MB")

    service = ObjectStorageService()
    upload = MediaUpload(
        user_id=current_user.id,
        storage_provider=settings_storage_provider(),
        bucket_name=service.bucket,
        object_key=service.create_object_key(user_id=current_user.id, filename=f"{uuid4().hex}-{payload.filename}"),
        original_filename=payload.filename,
        mime_type=payload.mime_type,
        size_bytes=payload.size_bytes,
        status="pending_upload",
    )
    db.add(upload)
    db.commit()
    db.refresh(upload)

    presigned = service.create_presigned_put(object_key=upload.object_key, mime_type=upload.mime_type)
    return MediaUploadInitResponse(
        upload_id=upload.id,
        upload_url=presigned.upload_url,
        object_key=presigned.object_key,
        expires_in=presigned.expires_in,
        required_headers=presigned.required_headers,
    )


@router.post("/uploads/{upload_id}/complete", response_model=MediaUploadPublic)
def complete_upload(
    upload_id: str,
    payload: MediaUploadCompleteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MediaUploadPublic:
    ObjectStorageService.ensure_ready()
    upload = db.get(MediaUpload, upload_id)
    if not upload or upload.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="上传记录不存在")

    service = ObjectStorageService()
    metadata = service.head_object(object_key=upload.object_key)
    actual_size = int(metadata.get("ContentLength") or 0)
    if actual_size != upload.size_bytes:
        raise HTTPException(status_code=400, detail="上传文件大小校验失败，请重新上传")

    upload.status = "uploaded"
    upload.etag = payload.etag or str(metadata.get("ETag") or "").strip('"') or None
    db.add(upload)
    db.commit()
    db.refresh(upload)

    return MediaUploadPublic(
        upload_id=upload.id,
        status=upload.status,
        object_key=upload.object_key,
        size_bytes=upload.size_bytes,
    )


def _compose_video_prompt(db: Session, fallback_prompt: str) -> str:
    prompts = db.get(SystemPrompt, 1)
    admin_prompt = (prompts.video_analysis_prompt or '').strip() if prompts else ''
    fallback_prompt = (fallback_prompt or '').strip()
    if not admin_prompt:
        return with_security_boundary(fallback_prompt)
    admin_prompt = with_security_boundary(admin_prompt)
    if '{input}' in admin_prompt:
        return admin_prompt.replace('{input}', fallback_prompt)
    if not fallback_prompt:
        return admin_prompt
    return f"{admin_prompt}\n\n【本次视频/音频分析补充要求】\n{fallback_prompt}"


@router.post("/analysis", response_model=AITextResponse)
def analyze_uploaded_media(
    payload: MediaAnalysisRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AITextResponse:
    ObjectStorageService.ensure_ready()
    upload = db.get(MediaUpload, payload.upload_id)
    if not upload or upload.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="上传记录不存在")
    if upload.status != "uploaded":
        raise HTTPException(status_code=400, detail="文件尚未上传完成")

    token_cost = 100 if current_user.tier == "vip" else 200
    if current_user.points < token_cost:
        raise HTTPException(status_code=400, detail="Not enough points")

    service = ObjectStorageService()
    file_bytes = service.download_bytes(object_key=upload.object_key)
    analysis_prompt = _compose_video_prompt(db, payload.prompt)
    text = sanitize_model_output(analyze_media_with_retries(
        analysis_prompt,
        file_bytes,
        filename=upload.original_filename,
        mime_type=upload.mime_type,
        upload_id=str(upload.id),
    ))

    current_user.points -= token_cost
    current_user.credits += token_cost
    upload.status = "analyzed"
    db.add(current_user)
    db.add(upload)
    db.commit()
    return AITextResponse(text=text)


def analyze_media_with_retries(
    prompt: str,
    file_bytes: bytes,
    *,
    filename: str,
    mime_type: str,
    upload_id: str,
) -> str:
    last_exc: Exception | None = None
    for attempt in range(1, 4):
        try:
            return analyze_media_bytes(prompt, file_bytes, filename=filename, mime_type=mime_type)
        except HTTPException as exc:
            last_exc = exc
            retryable = exc.status_code in {502, 503, 504}
            logger.warning(
                "media analysis attempt failed upload_id=%s attempt=%s status=%s detail=%s",
                upload_id,
                attempt,
                exc.status_code,
                str(exc.detail)[:500],
            )
            if not retryable or attempt >= 3:
                raise
            time.sleep(attempt * 2)
        except Exception as exc:
            last_exc = exc
            logger.exception("media analysis unexpected failure upload_id=%s attempt=%s", upload_id, attempt)
            if attempt >= 3:
                raise HTTPException(status_code=502, detail="媒体分析服务暂时不可用，请稍后重试") from exc
            time.sleep(attempt * 2)
    raise HTTPException(status_code=502, detail="媒体分析服务暂时不可用，请稍后重试") from last_exc


def settings_storage_provider() -> str:
    return settings.storage_provider or "s3"
