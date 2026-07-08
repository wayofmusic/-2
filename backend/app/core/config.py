from datetime import datetime
from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "SpeechPro API"
    app_env: str = "development"
    app_host: str = "0.0.0.0"
    app_port: int = 8000
    app_cors_origins: str = "http://localhost:3000"

    postgres_server: str = "127.0.0.1"
    postgres_port: int = 5432
    postgres_db: str = "speechpro"
    postgres_user: str = "speechpro"
    postgres_password: str = "speechpro"
    database_url: str = ""

    jwt_secret: str = "change-me-please-12345"
    jwt_expire_minutes: int = 60 * 24 * 7
    admin_bootstrap_email: str = ""
    gemini_api_key: str = ""

    video_direct_upload_enabled: bool = False
    storage_provider: str = "s3"
    storage_bucket: str = ""
    storage_region: str = "auto"
    storage_endpoint_url: str = ""
    storage_access_key_id: str = ""
    storage_secret_access_key: str = ""
    storage_signed_url_ttl_seconds: int = 900

    alipay_app_id: str = ""
    alipay_gateway: str = "https://openapi.alipay.com/gateway.do"
    alipay_return_url: str = ""
    alipay_notify_url: str = ""
    alipay_public_key: str = ""
    alipay_private_key: str = ""

    wechat_mini_app_id: str = ""
    wechat_mini_app_secret: str = ""

    wechat_pay_mch_id: str = ""
    wechat_pay_mch_serial_no: str = ""
    wechat_pay_private_key: str = ""
    wechat_pay_api_v3_key: str = ""
    wechat_pay_notify_url: str = ""
    wechat_pay_api_base_url: str = "https://api.mch.weixin.qq.com"

    # Xunfei Speech Recognition
    xfyun_appid: str = ""
    xfyun_api_secret: str = ""
    xfyun_api_key: str = ""

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.app_cors_origins.split(",") if origin.strip()]

    @property
    def sqlalchemy_database_uri(self) -> str:
        if self.database_url:
            return self.database_url
        return (
            f"postgresql+psycopg://{self.postgres_user}:{self.postgres_password}"
            f"@{self.postgres_server}:{self.postgres_port}/{self.postgres_db}"
        )

    def alipay_timestamp(self) -> str:
        return datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    @field_validator("jwt_secret")
    @classmethod
    def validate_jwt_secret(cls, value: str) -> str:
        if len(value) < 16:
            raise ValueError("JWT_SECRET must be at least 16 characters long")
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
