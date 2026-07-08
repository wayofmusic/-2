import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.models.memory import UserMemory
from app.models.user import User
from app.services.memory_context import build_memory_context, list_active_memories, normalize_category


class UserMemoryTest(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", future=True)
        self.SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=self.engine, future=True)
        User.__table__.create(bind=self.engine)
        UserMemory.__table__.create(bind=self.engine)
        with self.SessionLocal() as db:
            user = User(email="memory-user@example.com", password_hash="hash", points=100, credits=0)
            db.add(user)
            db.commit()
            self.user_id = user.id

    def test_build_memory_context_filters_scope_and_orders_by_importance(self):
        with self.SessionLocal() as db:
            db.add_all([
                UserMemory(user_id=self.user_id, scope="global", category="identity", content="用户是商协会副秘书长", importance=5, status="active"),
                UserMemory(user_id=self.user_id, scope="speech", category="style_preference", content="用户喜欢正式有力量的表达", importance=4, status="active"),
                UserMemory(user_id=self.user_id, scope="psychology", category="psychology_pattern", content="用户上台前容易紧张", importance=5, status="active"),
                UserMemory(user_id=self.user_id, scope="global", category="other", content="待确认信息", importance=5, status="pending"),
            ])
            db.commit()

            memories = list_active_memories(db, self.user_id, "speech")
            context = build_memory_context(memories)

        self.assertIn("用户是商协会副秘书长", context)
        self.assertIn("用户喜欢正式有力量的表达", context)
        self.assertNotIn("用户上台前容易紧张", context)
        self.assertNotIn("待确认信息", context)
        self.assertLess(context.index("用户是商协会副秘书长"), context.index("用户喜欢正式有力量的表达"))
        self.assertIn("身份角色记忆", context)
        self.assertIn("表达风格记忆", context)

    def test_legacy_categories_normalize_to_eight_memory_cards(self):
        self.assertEqual(normalize_category("identity"), "identity_role")
        self.assertEqual(normalize_category("style_preference"), "expression_style")
        self.assertEqual(normalize_category("common_scene"), "expression_scene")
        self.assertEqual(normalize_category("business_material"), "content_asset")
        self.assertEqual(normalize_category("audience"), "audience_profile")
        self.assertEqual(normalize_category("speech_asset"), "content_asset")
        self.assertEqual(normalize_category("psychology_pattern"), "psychological_state")
        self.assertEqual(normalize_category("growth_track"), "growth_track")


if __name__ == "__main__":
    unittest.main()
