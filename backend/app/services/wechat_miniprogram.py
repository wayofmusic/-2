from dataclasses import dataclass
from json import loads
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import urlopen

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.user import User

WECHAT_MINI_PASSWORD_HASH = "!wechat-mini-program!"
WECHAT_CODE2SESSION_URL = "https://api.weixin.qq.com/sns/jscode2session"
WECHAT_MINI_EMAIL_DOMAIN = "wx.speech.xuebage.top"
LEGACY_WECHAT_EMAIL_DOMAIN = "example.weixin.local"


@dataclass(frozen=True)
class WechatSession:
    openid: str
    session_key: str
    unionid: str | None = None


def exchange_code_for_session(code: str) -> WechatSession:
    if not settings.wechat_mini_app_id or not settings.wechat_mini_app_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Wechat mini program credentials are not configured",
        )

    query = urlencode(
        {
            "appid": settings.wechat_mini_app_id,
            "secret": settings.wechat_mini_app_secret,
            "js_code": code,
            "grant_type": "authorization_code",
        }
    )
    url = f"{WECHAT_CODE2SESSION_URL}?{query}"

    try:
        with urlopen(url, timeout=10) as response:
            data = loads(response.read().decode("utf-8"))
    except (OSError, URLError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Wechat login service is temporarily unavailable",
        ) from exc

    if data.get("errcode"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Wechat login failed: {data.get('errmsg', 'invalid code')}",
        )

    openid = data.get("openid")
    session_key = data.get("session_key")
    if not openid or not session_key:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Wechat login response missing openid or session_key",
        )

    return WechatSession(openid=openid, session_key=session_key, unionid=data.get("unionid"))


def _email_for_openid(openid: str) -> str:
    return f"wx_{openid}@{WECHAT_MINI_EMAIL_DOMAIN}"


def _repair_legacy_wechat_email(user: User) -> None:
    if user.wechat_openid and user.email.endswith(f"@{LEGACY_WECHAT_EMAIL_DOMAIN}"):
        user.email = _email_for_openid(user.wechat_openid)


def get_or_create_wechat_user(db: Session, wechat_session: WechatSession) -> User:
    user = db.scalar(select(User).where(User.wechat_openid == wechat_session.openid))
    if user:
        _repair_legacy_wechat_email(user)
        user.wechat_session_key = wechat_session.session_key
        if wechat_session.unionid:
            user.wechat_unionid = wechat_session.unionid
        db.commit()
        db.refresh(user)
        return user

    user = User(
        email=_email_for_openid(wechat_session.openid),
        password_hash=WECHAT_MINI_PASSWORD_HASH,
        display_name="微信用户",
        wechat_openid=wechat_session.openid,
        wechat_unionid=wechat_session.unionid,
        wechat_session_key=wechat_session.session_key,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user
