from __future__ import annotations

import shutil
from pathlib import Path

import boto3
from botocore.config import Config
from fastapi import HTTPException, status

from app.core.config import Settings


class R2Storage:
    def __init__(self, settings: Settings) -> None:
        self.bucket = settings.r2_bucket or ""
        self.client = boto3.client(
            "s3",
            endpoint_url=f"https://{settings.r2_account_id}.r2.cloudflarestorage.com",
            aws_access_key_id=settings.r2_access_key_id,
            aws_secret_access_key=settings.r2_secret_access_key,
            region_name="auto",
            config=Config(signature_version="s3v4"),
        )

    def put(self, key: str, data: bytes, content_type: str) -> None:
        self.client.put_object(
            Bucket=self.bucket, Key=key, Body=data, ContentType=content_type
        )

    def get(self, key: str) -> bytes:
        response = self.client.get_object(Bucket=self.bucket, Key=key)
        return response["Body"].read()

    def delete(self, key: str) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=key)


class LocalStorage:
    def __init__(self, settings: Settings, subdir: str = "attachments") -> None:
        self.root = (Path(settings.upload_dir).resolve() / subdir)

    def _path(self, key: str) -> Path:
        candidate = (self.root / Path(key).name).resolve()
        if self.root not in candidate.parents:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid storage key")
        return candidate

    def put(self, key: str, data: bytes, content_type: str) -> None:
        target = self._path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def get(self, key: str) -> bytes:
        target = self._path(key)
        if not target.is_file():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attachment not found")
        return target.read_bytes()

    def delete(self, key: str) -> None:
        self._path(key).unlink(missing_ok=True)


def get_avatar_storage(settings) -> R2Storage | LocalStorage:
    """Use R2 for avatars in production, local disk for development."""
    mode = settings.attachment_storage.lower()
    r2_configured = all(
        [settings.r2_account_id, settings.r2_access_key_id, settings.r2_secret_access_key, settings.r2_bucket]
    )
    if mode == "r2" or (mode == "auto" and r2_configured):
        if not r2_configured:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Cloudflare R2 storage is not configured",
            )
        return R2Storage(settings)
    if mode not in {"auto", "local"}:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unknown attachment storage mode",
        )
    return LocalStorage(settings, subdir="avatars")


def get_storage(settings) -> R2Storage | LocalStorage:
    mode = settings.attachment_storage.lower()
    r2_configured = all(
        [settings.r2_account_id, settings.r2_access_key_id, settings.r2_secret_access_key, settings.r2_bucket]
    )
    if mode == "r2" or (mode == "auto" and r2_configured):
        if not r2_configured:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Cloudflare R2 storage is not configured",
            )
        return R2Storage(settings)
    if mode not in {"auto", "local"}:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unknown attachment storage mode",
        )
    return LocalStorage(settings)
