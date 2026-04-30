import unittest
from datetime import datetime
from unittest.mock import Mock, patch

from fastapi.routing import APIRoute
from pydantic import ValidationError

from app.api.router import api_router
from app.schemas.auth import WechatMiniLoginRequest
from app.schemas.user import UserPublic
from app.models.user import User
from app.services.wechat_miniprogram import WechatSession, get_or_create_wechat_user


class WechatMiniProgramAuthTest(unittest.TestCase):
    def _make_public_ready(self, user: User) -> User:
        now = datetime.utcnow()
        user.id = user.id or "test-user-id"
        user.points = 50 if user.points is None else user.points
        user.credits = 0 if user.credits is None else user.credits
        user.tier = user.tier or "regular"
        user.role = user.role or "user"
        user.theme = user.theme or "system"
        user.locale = user.locale or "zh"
        user.check_in_count = 0 if user.check_in_count is None else user.check_in_count
        user.is_active = True if user.is_active is None else user.is_active
        user.created_at = user.created_at or now
        user.updated_at = user.updated_at or now
        return user

    def test_login_request_requires_js_code(self):
        payload = WechatMiniLoginRequest(code="wx-login-code")

        self.assertEqual(payload.code, "wx-login-code")
        with self.assertRaises(ValidationError):
            WechatMiniLoginRequest(code="")

    def test_api_router_exposes_miniprogram_login_endpoint(self):
        routes = [route for route in api_router.routes if isinstance(route, APIRoute)]

        self.assertTrue(
            any(route.path == "/mp/auth/login" and "POST" in route.methods for route in routes),
            "API router must expose POST /api/mp/auth/login",
        )

    def test_user_model_has_wechat_identity_fields(self):
        columns = User.__table__.columns

        self.assertIn("wechat_openid", columns)
        self.assertIn("wechat_unionid", columns)
        self.assertIn("wechat_session_key", columns)

    def test_get_or_create_wechat_user_reuses_existing_openid(self):
        existing_user = User(
            email="wx_existing_openid@example.weixin.local",
            password_hash="!wechat-mini-program!",
            wechat_openid="existing_openid",
            display_name="Old Name",
        )
        db = Mock()
        db.scalar.return_value = existing_user

        user = get_or_create_wechat_user(
            db,
            WechatSession(openid="existing_openid", session_key="new_session_key", unionid="union_1"),
        )

        self.assertIs(user, existing_user)
        self.assertEqual(existing_user.wechat_session_key, "new_session_key")
        self.assertEqual(existing_user.wechat_unionid, "union_1")
        self.assertEqual(existing_user.email, "wx_existing_openid@wx.speech.xuebage.top")
        UserPublic.model_validate(self._make_public_ready(existing_user))
        db.add.assert_not_called()
        db.commit.assert_called_once()
        db.refresh.assert_called_once_with(existing_user)

    def test_get_or_create_wechat_user_creates_new_user_for_new_openid(self):
        db = Mock()
        db.scalar.return_value = None

        user = get_or_create_wechat_user(
            db,
            WechatSession(openid="new_openid", session_key="session_key", unionid=None),
        )

        self.assertEqual(user.wechat_openid, "new_openid")
        self.assertEqual(user.wechat_session_key, "session_key")
        self.assertEqual(user.email, "wx_new_openid@wx.speech.xuebage.top")
        self.assertEqual(user.password_hash, "!wechat-mini-program!")
        UserPublic.model_validate(self._make_public_ready(user))
        db.add.assert_called_once_with(user)
        db.commit.assert_called_once()
        db.refresh.assert_called_once_with(user)

    def test_exchange_code_uses_wechat_jscode2session_endpoint(self):
        from app.services import wechat_miniprogram

        with patch.object(wechat_miniprogram.settings, "wechat_mini_app_id", "wx_app_id"), patch.object(
            wechat_miniprogram.settings, "wechat_mini_app_secret", "app_secret"
        ), patch("app.services.wechat_miniprogram.urlopen") as urlopen:
            response = Mock()
            response.__enter__ = Mock(return_value=response)
            response.__exit__ = Mock(return_value=None)
            response.read.return_value = b'{"openid":"openid_1","session_key":"session_1","unionid":"union_1"}'
            urlopen.return_value = response

            session = wechat_miniprogram.exchange_code_for_session("login_code")

        requested_url = urlopen.call_args.args[0]
        self.assertIn("https://api.weixin.qq.com/sns/jscode2session", requested_url)
        self.assertIn("appid=wx_app_id", requested_url)
        self.assertIn("secret=app_secret", requested_url)
        self.assertIn("js_code=login_code", requested_url)
        self.assertEqual(session.openid, "openid_1")
        self.assertEqual(session.session_key, "session_1")
        self.assertEqual(session.unionid, "union_1")


if __name__ == "__main__":
    unittest.main()
