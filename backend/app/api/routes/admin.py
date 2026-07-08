from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.core.config import settings
from app.db.session import get_db
from app.models.knowledge import KnowledgeItem
from app.models.settings import AIProviderConfig, FeatureFlag, SystemPrompt
from app.models.user import User
from app.schemas.admin import AIConfigPayload, AIConfigTestPayload, AIConfigTestResult, AdminBootstrapPayload, AdminUserUpdate, FeatureFlagPayload, FeatureFlagsPayload, KnowledgeItemPayload, KnowledgeItemPublic, SystemPromptPayload
from app.schemas.user import UserPublic
from app.services.admin_ai_config import build_admin_ai_config_response, test_ai_config

router = APIRouter()


def _get_or_create_prompts(db: Session) -> SystemPrompt:
    prompts = db.get(SystemPrompt, 1)
    if not prompts:
        prompts = SystemPrompt(id=1)
        db.add(prompts)
        db.commit()
        db.refresh(prompts)
    return prompts


def _get_or_create_ai_config(db: Session) -> AIProviderConfig:
    config = db.get(AIProviderConfig, 1)
    if not config:
        config = AIProviderConfig(id=1)
        db.add(config)
        db.commit()
        db.refresh(config)
    return config


def _get_or_create_feature_flag(db: Session, key: str, *, default: bool = False, description: str = '') -> FeatureFlag:
    flag = db.get(FeatureFlag, key)
    if not flag:
        flag = FeatureFlag(key=key, enabled=default, description=description)
        db.add(flag)
        db.commit()
        db.refresh(flag)
    return flag


@router.post("/bootstrap-admin", response_model=UserPublic)
def bootstrap_admin(payload: AdminBootstrapPayload, db: Session = Depends(get_db)) -> UserPublic:
    if not settings.admin_bootstrap_email:
        raise HTTPException(status_code=400, detail="ADMIN_BOOTSTRAP_EMAIL is not configured")
    if payload.email.lower() != settings.admin_bootstrap_email.lower():
        raise HTTPException(status_code=403, detail="Bootstrap email mismatch")
    admin_count = db.scalar(select(func.count()).select_from(User).where(User.role == "admin"))
    if admin_count and admin_count > 0:
        raise HTTPException(status_code=409, detail="An admin user already exists")

    user = db.scalar(select(User).where(User.email == payload.email.lower()))
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.role = "admin"
    db.add(user)
    db.commit()
    db.refresh(user)
    return UserPublic.model_validate(user)


@router.get("/users", response_model=list[UserPublic])
def list_users(_: User = Depends(require_admin), db: Session = Depends(get_db)) -> list[UserPublic]:
    users = db.scalars(select(User).order_by(User.created_at.desc())).all()
    return [UserPublic.model_validate(user) for user in users]


@router.patch("/users/{user_id}", response_model=UserPublic)
def update_user(
    user_id: str,
    payload: AdminUserUpdate,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserPublic:
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(user, field, value)
    if user.tier == "vip" and user.vip_expires_at is None:
        user.vip_expires_at = datetime.now(UTC)
    if user.tier == "regular":
        user.vip_expires_at = None
    db.add(user)
    db.commit()
    db.refresh(user)
    return UserPublic.model_validate(user)


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: str,
    current_admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> None:
    if current_admin.id == user_id:
        raise HTTPException(status_code=400, detail="Cannot delete your own admin account")
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    db.delete(user)
    db.commit()
    return None


@router.get("/features", response_model=FeatureFlagsPayload)
def get_features(_: User = Depends(require_admin), db: Session = Depends(get_db)) -> FeatureFlagsPayload:
    wechat_pay = _get_or_create_feature_flag(
        db,
        'wechat_pay_enabled',
        default=False,
        description='控制微信小程序 VIP/积分充值与微信支付入口是否显示',
    )
    checkin = _get_or_create_feature_flag(
        db,
        'checkin_enabled',
        default=False,
        description='控制小程序「我的」页签到入口与每日打卡奖励是否启用',
    )
    return FeatureFlagsPayload(
        wechat_pay_enabled=wechat_pay.enabled,
        checkin_enabled=checkin.enabled,
    )


@router.put("/features/wechat-pay", response_model=FeatureFlagsPayload)
def put_wechat_pay_feature(
    payload: FeatureFlagPayload,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> FeatureFlagsPayload:
    flag = _get_or_create_feature_flag(
        db,
        'wechat_pay_enabled',
        default=False,
        description='控制微信小程序 VIP/积分充值与微信支付入口是否显示',
    )
    flag.enabled = payload.enabled
    db.add(flag)
    db.commit()
    db.refresh(flag)
    checkin = db.get(FeatureFlag, 'checkin_enabled')
    return FeatureFlagsPayload(
        wechat_pay_enabled=flag.enabled,
        checkin_enabled=bool(checkin.enabled) if checkin else False,
    )


@router.put("/features/checkin", response_model=FeatureFlagsPayload)
def put_checkin_feature(
    payload: FeatureFlagPayload,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> FeatureFlagsPayload:
    flag = _get_or_create_feature_flag(
        db,
        'checkin_enabled',
        default=False,
        description='控制小程序「我的」页签到入口与每日打卡奖励是否启用',
    )
    flag.enabled = payload.enabled
    db.add(flag)
    db.commit()
    db.refresh(flag)
    wechat_pay = db.get(FeatureFlag, 'wechat_pay_enabled')
    return FeatureFlagsPayload(
        wechat_pay_enabled=bool(wechat_pay.enabled) if wechat_pay else False,
        checkin_enabled=flag.enabled,
    )


@router.get("/prompts", response_model=SystemPromptPayload)
def get_prompts(_: User = Depends(require_admin), db: Session = Depends(get_db)) -> SystemPromptPayload:
    prompts = _get_or_create_prompts(db)
    return SystemPromptPayload.model_validate(prompts, from_attributes=True)


@router.put("/prompts", response_model=SystemPromptPayload)
def put_prompts(
    payload: SystemPromptPayload,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SystemPromptPayload:
    prompts = _get_or_create_prompts(db)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(prompts, field, value)
    db.add(prompts)
    db.commit()
    db.refresh(prompts)
    return SystemPromptPayload.model_validate(prompts, from_attributes=True)


@router.get("/ai-config", response_model=dict)
def get_ai_config(_: User = Depends(require_admin), db: Session = Depends(get_db)) -> dict:
    config = _get_or_create_ai_config(db)
    return build_admin_ai_config_response(config)


@router.put("/ai-config", response_model=dict)
def put_ai_config(
    payload: AIConfigPayload,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict:
    config = _get_or_create_ai_config(db)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(config, field, value)
    db.add(config)
    db.commit()
    db.refresh(config)
    return build_admin_ai_config_response(config)


@router.post("/ai-config/test", response_model=AIConfigTestResult)
def post_ai_config_test(
    payload: AIConfigTestPayload,
    _: User = Depends(require_admin),
) -> AIConfigTestResult:
    return test_ai_config(payload)


@router.get("/knowledge", response_model=list[KnowledgeItemPublic])
def list_knowledge(_: User = Depends(require_admin), db: Session = Depends(get_db)) -> list[KnowledgeItemPublic]:
    items = db.scalars(select(KnowledgeItem).order_by(KnowledgeItem.updated_at.desc())).all()
    return [KnowledgeItemPublic.model_validate(item, from_attributes=True) for item in items]


@router.post("/knowledge", response_model=KnowledgeItemPublic, status_code=status.HTTP_201_CREATED)
def create_knowledge(
    payload: KnowledgeItemPayload,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> KnowledgeItemPublic:
    item = KnowledgeItem(**payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return KnowledgeItemPublic.model_validate(item, from_attributes=True)


@router.put("/knowledge/{item_id}", response_model=KnowledgeItemPublic)
def update_knowledge(
    item_id: str,
    payload: KnowledgeItemPayload,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> KnowledgeItemPublic:
    item = db.get(KnowledgeItem, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Knowledge item not found")
    for field, value in payload.model_dump().items():
        setattr(item, field, value)
    db.add(item)
    db.commit()
    db.refresh(item)
    return KnowledgeItemPublic.model_validate(item, from_attributes=True)


@router.delete("/knowledge/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_knowledge(item_id: str, _: User = Depends(require_admin), db: Session = Depends(get_db)) -> None:
    item = db.get(KnowledgeItem, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Knowledge item not found")
    db.delete(item)
    db.commit()
