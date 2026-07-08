import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.routes.ai import _charge_points
from app.models.user import User


class AIBillingTest(unittest.TestCase):
    def test_charge_points_accepts_user_loaded_from_another_session(self):
        engine = create_engine("sqlite:///:memory:", future=True)
        TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
        User.__table__.create(bind=engine)

        with TestingSessionLocal() as setup_db:
            user = User(
                email="stream-user@example.com",
                password_hash="hashed-password",
                points=50,
                credits=0,
                tier="regular",
                role="user",
                theme="system",
                locale="zh",
                check_in_count=0,
                is_active=True,
            )
            setup_db.add(user)
            setup_db.commit()
            user_id = user.id

        with TestingSessionLocal() as auth_db:
            current_user = auth_db.get(User, user_id)
            self.assertIsNotNone(current_user)

            with TestingSessionLocal() as route_db:
                _charge_points(route_db, current_user, 5)

        with TestingSessionLocal() as verify_db:
            charged_user = verify_db.get(User, user_id)
            self.assertIsNotNone(charged_user)
            self.assertEqual(charged_user.points, 45)
            self.assertEqual(charged_user.credits, 5)


if __name__ == "__main__":
    unittest.main()
