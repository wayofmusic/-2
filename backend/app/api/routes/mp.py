from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.db.session import get_db
from app.schemas.auth import TokenResponse, WechatMiniLoginRequest
from app.schemas.user import UserPublic
from app.services.wechat_miniprogram import exchange_code_for_session, get_or_create_wechat_user

router = APIRouter()


@router.post("/auth/login", response_model=TokenResponse)
def login(payload: WechatMiniLoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    wechat_session = exchange_code_for_session(payload.code)
    user = get_or_create_wechat_user(db, wechat_session)
    token = create_access_token(user.id)
    return TokenResponse(access_token=token, user=UserPublic.model_validate(user))
