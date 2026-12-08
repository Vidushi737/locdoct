"""Private file storage, magic-byte validation, and malware-scan hook interface."""

import asyncio
import hashlib
import re
import uuid
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, Protocol

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from app.core.config import Settings
from app.core.errors import (
    BadRequestError,
    NotFoundError,
    PayloadTooLargeError,
    UnsupportedMediaTypeError,
)

PHOTO_ALLOWED_MIMES = frozenset({"image/jpeg", "image/png"})
DOCUMENT_ALLOWED_MIMES = frozenset({"application/pdf", "image/jpeg", "image/png"})

_MIME_EXTENSIONS: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "application/pdf": ".pdf",
}

_EXTENSION_TO_MIME: dict[str, frozenset[str]] = {
    ".jpg": frozenset({"image/jpeg"}),
    ".jpeg": frozenset({"image/jpeg"}),
    ".png": frozenset({"image/png"}),
    ".pdf": frozenset({"application/pdf"}),
}

_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")


def sanitize_filename(filename: str | None) -> str:
    """Strip directory traversal and unsafe characters from original filename."""
    raw = Path(filename or "upload").name
    cleaned = _SAFE_FILENAME_RE.sub("_", raw).strip("._")
    return (cleaned or "upload")[:255]


def detect_mime_from_bytes(data: bytes) -> str | None:
    """Inspect magic bytes to determine real file type (never trust client headers)."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    return None


@dataclass(frozen=True)
class ValidatedUpload:
    """Validated file bytes and metadata ready for private storage."""

    data: bytes
    original_filename: str
    mime_type: str
    extension: str
    size_bytes: int
    sha256: str


class MalwareScanner(Protocol):
    """Pluggable malware scanning hook run before persisting uploaded bytes."""

    async def scan(self, *, data: bytes, mime_type: str, filename: str) -> None: ...


class NoOpMalwareScanner:
    """Default Phase 3 malware scanner hook (replace with ClamAV adapter in prod)."""

    async def scan(self, *, data: bytes, mime_type: str, filename: str) -> None:
        return None


class StorageBackend(Protocol):
    """Private object storage interface."""

    backend_name: str

    async def put_bytes(self, *, key: str, data: bytes) -> None: ...

    async def get_bytes(self, *, key: str) -> bytes: ...

    async def delete(self, *, key: str) -> None: ...


class LocalPrivateStorageBackend:
    """Local filesystem storage rooted inside a private non-served directory."""

    backend_name = "local"

    def __init__(self, base_dir: str | Path) -> None:
        self._base_dir = Path(base_dir).resolve()
        self._base_dir.mkdir(parents=True, exist_ok=True)

    def _resolve_safe_path(self, key: str) -> Path:
        candidate = (self._base_dir / key).resolve()
        if candidate != self._base_dir and self._base_dir not in candidate.parents:
            raise BadRequestError(
                code="INVALID_STORAGE_KEY",
                message="Storage path escapes configured root.",
            )
        return candidate

    async def put_bytes(self, *, key: str, data: bytes) -> None:
        target = self._resolve_safe_path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    async def get_bytes(self, *, key: str) -> bytes:
        target = self._resolve_safe_path(key)
        if not target.is_file():
            raise NotFoundError(code="FILE_NOT_FOUND", message="Stored file not found.")
        return target.read_bytes()

    async def delete(self, *, key: str) -> None:
        target = self._resolve_safe_path(key)
        if target.is_file():
            target.unlink()


class S3PrivateStorageBackend:
    """Private S3-compatible storage (Neon Object Storage, R2, MinIO, AWS S3)."""

    backend_name = "s3"

    def __init__(
        self,
        *,
        bucket: str,
        endpoint_url: str,
        region: str,
        access_key_id: str,
        secret_access_key: str,
        prefix: str = "",
        client: Any | None = None,
    ) -> None:
        self._bucket = bucket
        self._prefix = prefix.strip("/")
        self._client = client or boto3.client(
            "s3",
            endpoint_url=endpoint_url,
            region_name=region,
            aws_access_key_id=access_key_id,
            aws_secret_access_key=secret_access_key,
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                # Neon's S3 API does not need SDK-computed checksums; this also
                # matches the guidance for presigned uploads.
                request_checksum_calculation="when_required",
            ),
        )

    def _object_key(self, key: str) -> str:
        clean_key = key.lstrip("/")
        return f"{self._prefix}/{clean_key}" if self._prefix else clean_key

    async def put_bytes(self, *, key: str, data: bytes) -> None:
        await asyncio.to_thread(
            self._client.put_object,
            Bucket=self._bucket,
            Key=self._object_key(key),
            Body=data,
        )

    async def get_bytes(self, *, key: str) -> bytes:
        def _read() -> bytes:
            try:
                response = self._client.get_object(
                    Bucket=self._bucket, Key=self._object_key(key)
                )
            except ClientError as exc:
                code = exc.response.get("Error", {}).get("Code")
                if code in {"NoSuchKey", "NotFound", "404"}:
                    raise NotFoundError(
                        code="FILE_NOT_FOUND", message="Stored file not found."
                    ) from exc
                raise
            with response["Body"] as body:
                return body.read()

        return await asyncio.to_thread(_read)

    async def delete(self, *, key: str) -> None:
        await asyncio.to_thread(
            self._client.delete_object,
            Bucket=self._bucket,
            Key=self._object_key(key),
        )


@lru_cache(maxsize=8)
def _build_storage_backend(
    backend_name: str,
    local_path: str,
    s3_bucket: str | None,
    s3_endpoint_url: str | None,
    s3_region: str,
    s3_access_key_id: str | None,
    s3_secret_access_key: str | None,
    s3_prefix: str,
) -> StorageBackend:
    if backend_name == "s3":
        # Settings validation guarantees these values when backend_name is s3.
        assert s3_bucket and s3_endpoint_url and s3_access_key_id and s3_secret_access_key
        return S3PrivateStorageBackend(
            bucket=s3_bucket,
            endpoint_url=s3_endpoint_url,
            region=s3_region,
            access_key_id=s3_access_key_id,
            secret_access_key=s3_secret_access_key,
            prefix=s3_prefix,
        )
    return LocalPrivateStorageBackend(local_path)


def get_storage_backend(settings: Settings) -> StorageBackend:
    """Return the configured private storage backend, cached per configuration."""
    return _build_storage_backend(
        settings.storage_backend,
        settings.local_storage_path,
        settings.s3_bucket,
        settings.s3_endpoint_url,
        settings.s3_region,
        settings.s3_access_key_id,
        settings.s3_secret_access_key,
        settings.s3_prefix,
    )


async def validate_upload_bytes(
    *,
    data: bytes,
    filename: str | None,
    allowed_mimes: frozenset[str],
    max_mb: int,
    scanner: MalwareScanner | None = None,
) -> ValidatedUpload:
    """Validate size, magic bytes, extension consistency, and malware hook."""
    if not data:
        raise BadRequestError(code="EMPTY_FILE", message="Uploaded file is empty.")

    max_bytes = max_mb * 1024 * 1024
    if len(data) > max_bytes:
        raise PayloadTooLargeError(
            message=f"Uploaded file exceeds {max_mb} MB limit."
        )

    detected_mime = detect_mime_from_bytes(data)
    if detected_mime is None or detected_mime not in allowed_mimes:
        raise UnsupportedMediaTypeError(
            message="File type is not allowed. Accepted formats: "
            + ", ".join(sorted(allowed_mimes))
        )

    safe_name = sanitize_filename(filename)
    ext = Path(safe_name).suffix.lower()
    if ext and ext in _EXTENSION_TO_MIME and detected_mime not in _EXTENSION_TO_MIME[ext]:
        raise UnsupportedMediaTypeError(
            code="SPOOFED_FILE_EXTENSION",
            message="File content does not match its file extension.",
        )

    active_scanner = scanner or NoOpMalwareScanner()
    await active_scanner.scan(data=data, mime_type=detected_mime, filename=safe_name)

    digest = hashlib.sha256(data).hexdigest()
    return ValidatedUpload(
        data=data,
        original_filename=safe_name,
        mime_type=detected_mime,
        extension=_MIME_EXTENSIONS[detected_mime],
        size_bytes=len(data),
        sha256=digest,
    )


def generate_storage_key(prefix: str, extension: str) -> str:
    """Generate a non-enumerable randomized storage key."""
    clean_prefix = prefix.strip("/")
    return f"{clean_prefix}/{uuid.uuid4()}{extension}"
