import unittest
from datetime import UTC, datetime

from fastapi.routing import APIRoute
from pydantic import ValidationError

from app.api.routes.admin import router
from app.schemas.admin import AdminUserUpdate
from app.schemas.user import UserPublic


class AdminUserManagementSchemaTest(unittest.TestCase):
    def test_admin_update_accepts_vip_expiry_and_active_status(self):
        payload = AdminUserUpdate(vip_expires_at=datetime(2026, 5, 1, tzinfo=UTC), is_active=False)

        self.assertEqual(payload.vip_expires_at, datetime(2026, 5, 1, tzinfo=UTC))
        self.assertFalse(payload.is_active)

    def test_public_user_exposes_active_status(self):
        fields = UserPublic.model_fields

        self.assertIn("is_active", fields)

    def test_admin_router_exposes_delete_user_endpoint(self):
        routes = [route for route in router.routes if isinstance(route, APIRoute)]

        self.assertTrue(
            any(route.path == "/users/{user_id}" and "DELETE" in route.methods for route in routes),
            "Admin router must expose DELETE /users/{user_id}",
        )

    def test_admin_update_rejects_negative_points(self):
        with self.assertRaises(ValidationError):
            AdminUserUpdate(points=-1)


if __name__ == "__main__":
    unittest.main()
