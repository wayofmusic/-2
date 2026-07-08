from fastapi import APIRouter

from app.api.routes import admin, ai, app_config, auth, health, history, media, memories, mp, payments, speech_ws, users

api_router = APIRouter()
api_router.include_router(health.router, tags=["health"])
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(users.router, prefix="/me", tags=["me"])
# Backward-compatible alias for early Mini Program packages that called /api/users/*.
api_router.include_router(users.router, prefix="/users", tags=["users"])
api_router.include_router(history.router, prefix="/history", tags=["history"])
api_router.include_router(memories.router, prefix="/memories", tags=["memories"])
api_router.include_router(app_config.router, prefix="/app", tags=["app"])
api_router.include_router(ai.router, prefix="/ai", tags=["ai"])
api_router.include_router(media.router, prefix="/media", tags=["media"])
api_router.include_router(payments.router, prefix="/payments", tags=["payments"])
api_router.include_router(mp.router, prefix="/mp", tags=["miniprogram"])
api_router.include_router(admin.router, prefix="/admin", tags=["admin"])
api_router.include_router(speech_ws.router, tags=["speech"])
