from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.security import get_password_hash, verify_password
from app.db.session import get_db
from app.models.user import User
from app.schemas.user import PasswordUpdateRequest, PointsConsumeRequest, UserPublic, UserProfileUpdate
from app.services.wechat_miniprogram import WECHAT_MINI_PASSWORD_HASH

router = APIRouter()


@router.get("/profile", response_model=UserPublic)
def get_profile(current_user: User = Depends(get_current_user)) -> UserPublic:
    return UserPublic.model_validate(current_user)


@router.patch("/profile", response_model=UserPublic)
def update_profile(
    payload: UserProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserPublic:
    updates = payload.model_dump(exclude_unset=True)

    if "email" in updates and updates["email"]:
        email = str(updates["email"]).lower()
        existing = db.scalar(select(User).where(User.email == email))
        if existing and existing.id != current_user.id:
            raise HTTPException(status_code=400, detail="Email already registered")
        current_user.email = email
        updates.pop("email", None)

    if "phone" in updates and updates["phone"]:
        phone = str(updates["phone"]).strip()
        existing = db.scalar(select(User).where(User.phone == phone))
        if existing and existing.id != current_user.id:
            raise HTTPException(status_code=400, detail="Phone already registered")
        current_user.phone = phone
        updates.pop("phone", None)

    for field, value in updates.items():
        setattr(current_user, field, value)
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return UserPublic.model_validate(current_user)


@router.patch("/password")
def update_password(
    payload: PasswordUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    is_wechat_placeholder_password = current_user.password_hash == WECHAT_MINI_PASSWORD_HASH
    if not is_wechat_placeholder_password:
        if not payload.current_password or not verify_password(payload.current_password, current_user.password_hash):
            raise HTTPException(status_code=400, detail="Current password is incorrect")
    current_user.password_hash = get_password_hash(payload.new_password)
    db.add(current_user)
    db.commit()
    return {"message": "Password updated successfully"}


@router.post("/check-in", response_model=UserPublic)
def check_in(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> UserPublic:
    now = datetime.now(UTC)
    if current_user.last_check_in_at and current_user.last_check_in_at.date() == now.date():
        raise HTTPException(status_code=400, detail="Already checked in today")

    current_user.points += 10
    current_user.check_in_count += 1
    current_user.last_check_in_at = now
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return UserPublic.model_validate(current_user)


@router.post("/recharge", response_model=UserPublic)
def recharge(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> UserPublic:
    raise HTTPException(status_code=410, detail="Recharge now requires creating a payment order via /api/payments/orders")


@router.post("/upgrade-vip", response_model=UserPublic)
def upgrade_vip(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> UserPublic:
    raise HTTPException(status_code=410, detail="VIP purchase now requires creating a payment order via /api/payments/orders")


@router.post("/consume-points", response_model=UserPublic)
def consume_points(
    payload: PointsConsumeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserPublic:
    if payload.points < 0 or payload.credits < 0:
        raise HTTPException(status_code=400, detail="Points and credits must be non-negative")
    if current_user.points < payload.points:
        raise HTTPException(status_code=400, detail="Not enough points")

    current_user.points -= payload.points
    current_user.credits += payload.credits
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return UserPublic.model_validate(current_user)
