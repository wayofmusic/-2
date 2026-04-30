from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import boto3
from botocore.client import Config
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import HTTPException

from app.core.config import settings


@dataclass
class PresignedUpload:
    upload_url: str
    object_key: str
    required_headers: dict[str, str]
    expires_in: int


class ObjectStorageService:
    def __init__(self) -> None:
        self.bucket = settings.storage_bucket
        self._client = boto3.client(
            "s3",
            endpoint_url=settings.storage_endpoint_url or None,
            region_name=settings.storage_region,
            aws_access_key_id=settings.storage_access_key_id,
            aws_secret_access_key=settings.storage_secret_access_key,
            config=Config(signature_version="s3v4"),
        )

    @staticmethod
    def is_configured() -> bool:
        return all(
            [
                settings.storage_bucket,
                settings.storage_access_key_id,
                settings.storage_secret_access_key,
            ]
        )

    @staticmethod
    def ensure_ready() -> None:
        if not settings.video_direct_upload_enabled:
            raise HTTPException(status_code=503, detail="直传加速功能尚未开启")
        if not ObjectStorageService.is_configured():
            raise HTTPException(status_code=503, detail="对象存储尚未配置完成")

    def create_presigned_put(self, *, object_key: str, mime_type: str) -> PresignedUpload:
        try:
            upload_url = self._client.generate_presigned_url(
                "put_object",
                Params={
                    "Bucket": self.bucket,
                    "Key": object_key,
                    "ContentType": mime_type,
                },
                ExpiresIn=settings.storage_signed_url_ttl_seconds,
            )
        except (BotoCoreError, ClientError) as exc:
            raise HTTPException(status_code=502, detail=f"生成上传地址失败：{exc}") from exc
        return PresignedUpload(
            upload_url=upload_url,
            object_key=object_key,
            required_headers={"Content-Type": mime_type},
            expires_in=settings.storage_signed_url_ttl_seconds,
        )

    def head_object(self, *, object_key: str) -> dict:
        try:
            return self._client.head_object(Bucket=self.bucket, Key=object_key)
        except (BotoCoreError, ClientError) as exc:
            raise HTTPException(status_code=404, detail=f"未找到已上传文件：{exc}") from exc

    def download_bytes(self, *, object_key: str) -> bytes:
        try:
            response = self._client.get_object(Bucket=self.bucket, Key=object_key)
            body = response["Body"].read()
            return body
        except (BotoCoreError, ClientError) as exc:
            raise HTTPException(status_code=502, detail=f"读取对象存储文件失败：{exc}") from exc

    def create_object_key(self, *, user_id: str, filename: str) -> str:
        safe_name = Path(filename).name.replace(" ", "-")
        return f"media/{user_id}/{safe_name}"
