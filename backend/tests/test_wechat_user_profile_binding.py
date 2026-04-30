import unittest
from datetime import datetime
from unittest.mock import Mock

from fastapi import HTTPException

from app.api.routes.users import update_password, update_profile
from app.core.security import get_password_hash
from app.models.user import User
from app.schemas.user import PasswordUpdateRequest, UserProfileUpdate
from app.services.wechat_miniprogram import WECHAT_MINI_PASSWORD_HASH


class WechatUserProfileBindingTest(unittest.TestCase):
    def _user(self, **kwargs):
        now = datetime.utcnow()
        data = {
            "id": "user-1",
            "email": "wx_openid@wx.speech.xuebage.top",
            "password_hash": WECHAT_MINI_PASSWORD_HASH,
            "display_name": "微信用户",
            "wechat_openid": "openid",
            "points": 50,
            "credits": 0,
            "tier": "regular",
            "role": "user",
            "theme": "system",
            "locale": "zh",
            "check_in_count": 0,
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        }
        data.update(kwargs)
        return User(**data)

    def test_wechat_user_can_bind_display_name_email_and_phone(self):
        user = self._user()
        db = Mock()
        db.scalar.return_value = None

        result = update_profile(
            UserProfileUpdate(display_name="王小明", email="xiaoming@example.com", phone="13800138000"),
            current_user=user,
            db=db,
        )

        self.assertEqual(result.display_name, "王小明")
        self.assertEqual(result.email, "xiaoming@example.com")
        self.assertEqual(result.phone, "13800138000")
        db.commit.assert_called_once()

    def test_binding_email_rejects_email_owned_by_another_user(self):
        user = self._user()
        other = self._user(id="user-2", email="taken@example.com")
        db = Mock()
        db.scalar.return_value = other

        with self.assertRaises(HTTPException) as cm:
            update_profile(UserProfileUpdate(email="taken@example.com"), current_user=user, db=db)

        self.assertEqual(cm.exception.status_code, 400)

    def test_wechat_placeholder_password_can_be_set_without_current_password(self):
        user = self._user()
        db = Mock()

        update_password(PasswordUpdateRequest(new_password="new-password-123"), current_user=user, db=db)

        self.assertNotEqual(user.password_hash, WECHAT_MINI_PASSWORD_HASH)
        db.commit.assert_called_once()

    def test_existing_password_user_still_needs_current_password(self):
        user = self._user(password_hash=get_password_hash("old-password-123"))
        db = Mock()

        with self.assertRaises(HTTPException) as cm:
            update_password(PasswordUpdateRequest(new_password="new-password-123"), current_user=user, db=db)

        self.assertEqual(cm.exception.status_code, 400)


if __name__ == "__main__":
    unittest.main()
