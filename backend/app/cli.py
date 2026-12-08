"""Off-platform management CLI for operator workflows (e.g., doctor verification)."""

import argparse
import asyncio
import json
import sys
import uuid

from sqlalchemy import select

from app.core.config import get_settings
from app.core.errors import AppError
from app.db import models as _models  # noqa: F401
from app.db.session import create_engine_and_sessionmaker
from app.modules.doctors.models import Doctor
from app.modules.doctors.verification import ManualOffPlatformProvider


async def verify_doctor_command(
    *,
    doctor_id: uuid.UUID,
    approve: bool,
    notes: str,
) -> dict[str, str]:
    settings = get_settings()
    engine, session_factory = create_engine_and_sessionmaker(settings)
    if engine is None or session_factory is None:
        raise RuntimeError("DATABASE_URL must be configured to run CLI verification.")

    try:
        async with session_factory() as db:
            doctor = (
                await db.execute(
                    select(Doctor).where(Doctor.id == doctor_id, Doctor.deleted_at.is_(None))
                )
            ).scalar_one_or_none()
            if doctor is None:
                raise ValueError(f"Doctor {doctor_id} not found.")

            provider = ManualOffPlatformProvider()
            if approve:
                updated = await provider.approve(
                    db,
                    doctor=doctor,
                    notes=notes or None,
                    actor_label="cli:verify-doctor",
                )
            else:
                updated = await provider.reject(
                    db,
                    doctor=doctor,
                    notes=notes,
                    actor_label="cli:verify-doctor",
                )
            return {
                "doctor_id": str(updated.id),
                "verification_status": updated.verification_status,
                "verified_at": updated.verified_at.isoformat() if updated.verified_at else "",
                "verification_notes": updated.verification_notes or "",
            }
    finally:
        await engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description="LOCDOCT operator management CLI")
    subparsers = parser.add_subparsers(dest="command", required=True)

    verify_parser = subparsers.add_parser(
        "verify-doctor", help="Approve or reject a doctor verification submission"
    )
    verify_parser.add_argument("doctor_id", type=uuid.UUID, help="Doctor profile UUID")
    decision_group = verify_parser.add_mutually_exclusive_group(required=True)
    decision_group.add_argument("--approve", action="store_true", help="Mark doctor VERIFIED")
    decision_group.add_argument("--reject", action="store_true", help="Mark doctor REJECTED")
    verify_parser.add_argument("--notes", default="", help="Verification notes")

    args = parser.parse_args()
    if args.command == "verify-doctor":
        try:
            result = asyncio.run(
                verify_doctor_command(
                    doctor_id=args.doctor_id,
                    approve=bool(args.approve),
                    notes=args.notes,
                )
            )
        except (AppError, ValueError, RuntimeError) as exc:
            print(json.dumps({"error": str(exc)}), file=sys.stderr)
            sys.exit(1)
        print(json.dumps(result))


if __name__ == "__main__":
    main()
