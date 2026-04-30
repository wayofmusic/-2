from __future__ import annotations

from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.db.session import get_db
from app.models.media import MediaUpload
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
from app.services.object_storage import ObjectStorageService

router = APIRouter()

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
    text = analyze_media_bytes(payload.prompt, file_bytes, filename=upload.original_filename, mime_type=upload.mime_type)

    current_user.points -= token_cost
    current_user.credits += token_cost
    upload.status = "analyzed"
    db.add(current_user)
    db.add(upload)
    db.commit()
    return AITextResponse(text=text)


def settings_storage_provider() -> str:
    return settings.storage_provider or "s3"
