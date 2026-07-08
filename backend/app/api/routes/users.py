from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.security import get_password_hash, verify_password
from app.db.session import get_db
from app.models.user import User
from app.schemas.user import PasswordUpdateRequest, PointsConsumeRequest, UserPublic, UserProfileUpdate
from app.services.wechat_miniprogram import WECHAT_MINI_PASSWORD_HASH

router = APIRouter()

AVATAR_DIR = Path(__file__).resolve().parents[3] / "static" / "avatars"
ALLOWED_AVATAR_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}
MAX_AVATAR_BYTES = 2 * 1024 * 1024


def _avatar_url(filename: str) -> str:
    return f"/api/me/avatar-files/{filename}"


@router.get("/avatar-files/{filename}")
def get_avatar_file(filename: str):
    if "/" in filename or ".." in filename:
        raise HTTPException(status_code=404, detail="Avatar not found")
    file_path = AVATAR_DIR / filename
    if not file_path.exists() or not file_path.is_file():
        raise HTTPException(status_code=404, detail="Avatar not found")
    return FileResponse(file_path)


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


@router.post("/avatar", response_model=UserPublic)
async def upload_avatar(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserPublic:
    content_type = (file.content_type or "").split(";")[0].lower()
    suffix = ALLOWED_AVATAR_TYPES.get(content_type)
    if not suffix:
        raise HTTPException(status_code=400, detail="Avatar must be a JPG, PNG, or WebP image")

    AVATAR_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{current_user.id}-{uuid4().hex}{suffix}"
    file_path = AVATAR_DIR / filename
    total = 0
    try:
        with file_path.open("wb") as out:
            while chunk := await file.read(1024 * 1024):
                total += len(chunk)
                if total > MAX_AVATAR_BYTES:
                    out.close()
                    file_path.unlink(missing_ok=True)
                    raise HTTPException(status_code=413, detail="Avatar image must be smaller than 2MB")
                out.write(chunk)
    finally:
        await file.close()

    old_url = current_user.photo_url or ""
    current_user.photo_url = _avatar_url(filename)
    db.add(current_user)
    db.commit()
    db.refresh(current_user)

    if old_url.startswith("/api/me/avatar-files/"):
        old_file = AVATAR_DIR / old_url.rsplit("/", 1)[-1]
        if old_file.name != filename:
            old_file.unlink(missing_ok=True)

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

    # 21 天阶梯奖励：1-6 天 +10 / 第 7 天 +10+100 / 8-13 天 +20 / 第 14 天 +20+200 /
    #                 15-20 天 +30 / 第 21 天 +30+300 / 第 22 天 重新从第 1 天开始
    # 周期内序号 day_in_cycle ∈ [1, 21]
    day_in_cycle = (current_user.check_in_count % 21) + 1
    base_reward, bonus = 10, 0
    if day_in_cycle <= 6:
        base_reward, bonus = 10, 0
    elif day_in_cycle == 7:
        base_reward, bonus = 10, 100
    elif day_in_cycle <= 13:
        base_reward, bonus = 20, 0
    elif day_in_cycle == 14:
        base_reward, bonus = 20, 200
    elif day_in_cycle <= 20:
        base_reward, bonus = 30, 0
    else:  # day_in_cycle == 21
        base_reward, bonus = 30, 300

    total_reward = base_reward + bonus
    current_user.points += total_reward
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
