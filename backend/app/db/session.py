from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker

from app.core.config import settings
from app.db.base import Base

engine = create_engine(settings.sqlalchemy_database_uri, future=True, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _ensure_ai_config_columns() -> None:
    inspector = inspect(engine)
    columns = {column['name'] for column in inspector.get_columns('ai_provider_configs')}
    statements: list[str] = []
    if 'custom_api_key' not in columns:
        statements.append("ALTER TABLE ai_provider_configs ADD COLUMN custom_api_key VARCHAR(500)")
    if 'paid_api_key' not in columns:
        statements.append("ALTER TABLE ai_provider_configs ADD COLUMN paid_api_key VARCHAR(500)")
    if 'video_provider_type' not in columns:
        statements.append("ALTER TABLE ai_provider_configs ADD COLUMN video_provider_type VARCHAR(20) DEFAULT 'google' NOT NULL")
    if 'video_base_url' not in columns:
        statements.append("ALTER TABLE ai_provider_configs ADD COLUMN video_base_url VARCHAR(500)")
    if 'video_model' not in columns:
        statements.append("ALTER TABLE ai_provider_configs ADD COLUMN video_model VARCHAR(120)")
    if 'video_api_key' not in columns:
        statements.append("ALTER TABLE ai_provider_configs ADD COLUMN video_api_key VARCHAR(500)")
    if not statements:
        return
    with engine.begin() as conn:
        for statement in statements:
            conn.execute(text(statement))


def _ensure_user_wechat_columns() -> None:
    inspector = inspect(engine)
    columns = {column['name'] for column in inspector.get_columns('users')}
    statements: list[str] = []
    if 'photo_url' not in columns:
        statements.append("ALTER TABLE users ADD COLUMN photo_url VARCHAR(500)")
    if 'wechat_openid' not in columns:
        statements.append("ALTER TABLE users ADD COLUMN wechat_openid VARCHAR(120)")
        statements.append("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_wechat_openid ON users (wechat_openid)")
    if 'wechat_unionid' not in columns:
        statements.append("ALTER TABLE users ADD COLUMN wechat_unionid VARCHAR(120)")
        statements.append("CREATE INDEX IF NOT EXISTS ix_users_wechat_unionid ON users (wechat_unionid)")
    if 'wechat_session_key' not in columns:
        statements.append("ALTER TABLE users ADD COLUMN wechat_session_key VARCHAR(255)")
    if 'phone' not in columns:
        statements.append("ALTER TABLE users ADD COLUMN phone VARCHAR(30)")
        statements.append("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_phone ON users (phone)")
    if not statements:
        return
    with engine.begin() as conn:
        for statement in statements:
            conn.execute(text(statement))


def _ensure_system_prompt_columns() -> None:
    inspector = inspect(engine)
    columns = {column['name'] for column in inspector.get_columns('system_prompts')}
    statements: list[str] = []
    if 'memory_extraction_prompt' not in columns:
        statements.append("ALTER TABLE system_prompts ADD COLUMN memory_extraction_prompt TEXT")
    if not statements:
        return
    with engine.begin() as conn:
        for statement in statements:
            conn.execute(text(statement))


def init_db() -> None:
    from app.models import chat, knowledge, media, memory, payment, settings as setting_models, user  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _ensure_ai_config_columns()
    _ensure_user_wechat_columns()
    _ensure_system_prompt_columns()
