"""Private storage backend tests (local filesystem and S3-compatible)."""

import io
from pathlib import Path
from typing import Any

import pytest
from botocore.exceptions import ClientError

from app.core.errors import NotFoundError
from app.core.storage import LocalPrivateStorageBackend, S3PrivateStorageBackend


class _FakeS3Client:
    def __init__(self) -> None:
        self.objects: dict[str, bytes] = {}

    def put_object(self, *, Bucket: str, Key: str, Body: bytes) -> None:
        self.objects[Key] = Body

    def get_object(self, *, Bucket: str, Key: str) -> dict[str, Any]:
        if Key not in self.objects:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        return {"Body": io.BytesIO(self.objects[Key])}

    def delete_object(self, *, Bucket: str, Key: str) -> None:
        self.objects.pop(Key, None)


async def test_local_storage_round_trip(tmp_path: Path) -> None:
    storage = LocalPrivateStorageBackend(tmp_path)
    await storage.put_bytes(key="doctor-photos/test.png", data=b"png")
    assert await storage.get_bytes(key="doctor-photos/test.png") == b"png"
    await storage.delete(key="doctor-photos/test.png")

    with pytest.raises(NotFoundError):
        await storage.get_bytes(key="doctor-photos/test.png")


async def test_s3_storage_round_trip_and_prefix() -> None:
    client = _FakeS3Client()
    storage = S3PrivateStorageBackend(
        bucket="locdoct-private",
        endpoint_url="https://storage.example.test",
        region="ap-southeast-1",
        access_key_id="test-key",
        secret_access_key="test-secret",
        prefix="locdoct",
        client=client,
    )

    await storage.put_bytes(key="/doctor-photos/test.png", data=b"png")
    assert client.objects == {"locdoct/doctor-photos/test.png": b"png"}
    assert await storage.get_bytes(key="doctor-photos/test.png") == b"png"

    await storage.delete(key="doctor-photos/test.png")
    with pytest.raises(NotFoundError):
        await storage.get_bytes(key="doctor-photos/test.png")


async def test_s3_storage_missing_key_raises_not_found() -> None:
    storage = S3PrivateStorageBackend(
        bucket="locdoct-private",
        endpoint_url="https://storage.example.test",
        region="ap-southeast-1",
        access_key_id="test-key",
        secret_access_key="test-secret",
        client=_FakeS3Client(),
    )
    with pytest.raises(NotFoundError):
        await storage.get_bytes(key="missing.pdf")
