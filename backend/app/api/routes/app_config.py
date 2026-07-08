from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.db.session import get_db
from app.models.knowledge import KnowledgeItem
from app.models.settings import AIProviderConfig, FeatureFlag, SystemPrompt
from app.models.user import User
from app.schemas.admin import AIConfigPayload, FeatureFlagsPayload, KnowledgeItemPublic, SystemPromptPayload
from app.services.object_storage import ObjectStorageService

router = APIRouter()


@router.get("/features", response_model=FeatureFlagsPayload)
def get_public_features(db: Session = Depends(get_db)) -> FeatureFlagsPayload:
    wechat_pay = db.get(FeatureFlag, 'wechat_pay_enabled')
    checkin = db.get(FeatureFlag, 'checkin_enabled')
    return FeatureFlagsPayload(
        wechat_pay_enabled=bool(wechat_pay.enabled) if wechat_pay else False,
        checkin_enabled=bool(checkin.enabled) if checkin else False,
    )


@router.get("/prompts", response_model=SystemPromptPayload)
def get_prompts(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SystemPromptPayload:
    # Public app clients no longer receive raw backend prompts. AI routes read
    # admin prompts server-side, so normal users do not need these secrets in
    # browser/mini-program traffic. Admins can still use /api/admin/prompts.
    if current_user.role != 'admin':
        return SystemPromptPayload()
    prompts = db.get(SystemPrompt, 1)
    if not prompts:
        return SystemPromptPayload()
    return SystemPromptPayload.model_validate(prompts, from_attributes=True)


@router.get("/ai-config", response_model=AIConfigPayload)
def get_ai_config(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIConfigPayload:
    config = db.get(AIProviderConfig, 1)
    direct_upload_ready = settings.video_direct_upload_enabled and ObjectStorageService.is_configured()
    if not config:
        return AIConfigPayload(video_direct_upload_enabled=direct_upload_ready)
    return AIConfigPayload(
        video_direct_upload_enabled=direct_upload_ready,
        provider_type=config.provider_type,
        custom_base_url=config.custom_base_url,
        custom_model=config.custom_model,
        custom_api_key=None,
        is_paid_enabled=config.is_paid_enabled,
        paid_base_url=config.paid_base_url,
        paid_model=config.paid_model,
        paid_api_key=None,
        video_provider_type=config.video_provider_type,
        video_base_url=config.video_base_url,
        video_model=config.video_model,
        video_api_key=None,
    )


@router.get("/knowledge", response_model=list[KnowledgeItemPublic])
def get_knowledge(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[KnowledgeItemPublic]:
    # Do not expose raw knowledge-base content to normal clients. Admins manage
    # knowledge through /api/admin/knowledge; AI routes can apply internal
    # knowledge server-side without sending it to the browser/mini-program.
    if current_user.role != 'admin':
        return []
    items = db.scalars(select(KnowledgeItem).order_by(KnowledgeItem.updated_at.desc())).all()
    return [KnowledgeItemPublic.model_validate(item, from_attributes=True) for item in items]
