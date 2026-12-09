"""Off-platform management CLI for operator workflows (e.g., doctor verification)."""

import argparse
import asyncio
import csv
import json
import sys
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path

from sqlalchemy import select

from app.core.config import get_settings
from app.core.errors import AppError
from app.db import models as _models  # noqa: F401
from app.db.session import create_engine_and_sessionmaker
from app.modules.doctors.models import Doctor
from app.modules.doctors.verification import ManualOffPlatformProvider
from app.modules.medfind.models import Medicine, MedicineCategory, Pharmacy
from app.modules.medfind.service import (
    InventoryImportRow,
    create_pharmacy_record,
    import_medfind_inventory,
)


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


async def import_medfind_inventory_command(*, file_path: Path) -> dict[str, int]:
    """Import verified CSV or JSON pharmacy inventory rows into MedFind."""
    settings = get_settings()
    engine, session_factory = create_engine_and_sessionmaker(settings)
    if engine is None or session_factory is None:
        raise RuntimeError("DATABASE_URL must be configured to import inventory.")

    raw_rows: list[dict[str, str]]
    if file_path.suffix.lower() == ".json":
        parsed = json.loads(file_path.read_text(encoding="utf-8"))
        if not isinstance(parsed, list):
            raise ValueError("JSON import file must contain an array of inventory objects.")
        raw_rows = parsed
    elif file_path.suffix.lower() == ".csv":
        with file_path.open("r", encoding="utf-8", newline="") as handle:
            raw_rows = list(csv.DictReader(handle))
    else:
        raise ValueError("Unsupported import format; expected .json or .csv.")

    import_rows: list[InventoryImportRow] = []
    for item in raw_rows:
        source_val = str(item.get("source") or "VERIFIED_IMPORT").strip()
        if source_val not in ("VERIFIED_IMPORT", "PLATFORM_UPDATE", "PARTNER_API"):
            source_val = "VERIFIED_IMPORT"
        confirmed_raw = item.get("last_confirmed_at")
        confirmed_at = (
            datetime.fromisoformat(str(confirmed_raw)) if confirmed_raw else datetime.now(UTC)
        )
        import_rows.append(
            InventoryImportRow(
                pharmacy_id=uuid.UUID(str(item["pharmacy_id"])),
                medicine_id=uuid.UUID(str(item["medicine_id"])),
                quantity=int(item["quantity"]),
                price=Decimal(str(item["price"])),
                source=source_val,  # type: ignore[arg-type]
                confirmed_at=confirmed_at,
                notes=str(item.get("notes") or f"CLI import from {file_path.name}"),
            )
        )

    try:
        async with session_factory() as db:
            count = await import_medfind_inventory(db, rows=import_rows)
            return {"imported": count}
    finally:
        await engine.dispose()


async def seed_dev_data_command() -> dict[str, int]:
    """Seed strictly synthetic MedFind catalog and sample pharmacies for development."""
    settings = get_settings()
    if settings.app_env == "production":
        raise RuntimeError("seed-dev-data is disabled when APP_ENV=production.")
    engine, session_factory = create_engine_and_sessionmaker(settings)
    if engine is None or session_factory is None:
        raise RuntimeError("DATABASE_URL must be configured to seed development data.")

    try:
        async with session_factory() as db:
            cat = (
                await db.execute(
                    select(MedicineCategory).where(MedicineCategory.slug == "synthetic-analgesics")
                )
            ).scalar_one_or_none()
            if cat is None:
                cat = MedicineCategory(
                    name="Analgesics & Antipyretics (Synthetic Dev)",
                    slug="synthetic-analgesics",
                )
                db.add(cat)
                await db.flush()

            meds_data = [
                ("Paracare 500 (Synthetic Dev)", "Paracetamol", "500mg", "Tablet", False, None),
                (
                    "AmoxiSample 625 (Synthetic Dev)",
                    "Amoxicillin + Clavulanic Acid",
                    "625mg",
                    "Tablet",
                    True,
                    "Schedule H",
                ),
                ("CetriDev 10 (Synthetic Dev)", "Cetirizine", "10mg", "Tablet", False, None),
            ]
            created_meds: list[Medicine] = []
            for brand, generic, strength, form, rx_req, sched in meds_data:
                existing_med = (
                    await db.execute(select(Medicine).where(Medicine.brand_name == brand))
                ).scalar_one_or_none()
                if existing_med is None:
                    existing_med = Medicine(
                        category_id=cat.id,
                        brand_name=brand,
                        generic_name=generic,
                        strength=strength,
                        dosage_form=form,
                        manufacturer="Synthetic Dev Pharma",
                        requires_prescription=rx_req,
                        schedule_class=sched,
                    )
                    db.add(existing_med)
                    await db.flush()
                created_meds.append(existing_med)

            pharms_data = [
                (
                    "Sample Care Pharmacy (Synthetic Dev)",
                    "101 Dev Avenue, Sector 5",
                    "Bengaluru",
                    12.9716,
                    77.5946,
                    "+918000000101",
                    "VERIFIED",
                    "API",
                ),
                (
                    "Sample Corner Chemist (Synthetic Dev)",
                    "42 Test Street",
                    "Bengaluru",
                    12.9780,
                    77.6010,
                    "+918000000102",
                    "UNVERIFIED",
                    "PHONE_ONLY",
                ),
            ]
            created_pharms: list[Pharmacy] = []
            for name, addr, city, lat, lng, phone, ver, chan in pharms_data:
                existing_pharm = (
                    await db.execute(select(Pharmacy).where(Pharmacy.name == name))
                ).scalar_one_or_none()
                if existing_pharm is None:
                    existing_pharm = create_pharmacy_record(
                        name=name,
                        address=addr,
                        city=city,
                        lat=lat,
                        lng=lng,
                        phone=phone,
                        hours={"mon_sat": "08:00-21:00"},
                        verification_status=ver,
                        reservation_channel=chan,
                    )
                    db.add(existing_pharm)
                    await db.flush()
                created_pharms.append(existing_pharm)

            now = datetime.now(UTC)
            rows = [
                InventoryImportRow(
                    pharmacy_id=created_pharms[0].id,
                    medicine_id=created_meds[0].id,
                    quantity=25,
                    price=Decimal("32.50"),
                    confirmed_at=now - timedelta(hours=1),
                    notes="Synthetic recent dev seed",
                ),
                InventoryImportRow(
                    pharmacy_id=created_pharms[1].id,
                    medicine_id=created_meds[0].id,
                    quantity=10,
                    price=Decimal("35.00"),
                    confirmed_at=now - timedelta(days=3),
                    notes="Synthetic stale dev seed",
                ),
                InventoryImportRow(
                    pharmacy_id=created_pharms[0].id,
                    medicine_id=created_meds[1].id,
                    quantity=12,
                    price=Decimal("180.00"),
                    confirmed_at=now - timedelta(hours=2),
                    notes="Synthetic Rx medicine dev seed",
                ),
            ]
            imported = await import_medfind_inventory(db, rows=rows)
            return {
                "medicines": len(created_meds),
                "pharmacies": len(created_pharms),
                "inventory": imported,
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

    import_parser = subparsers.add_parser(
        "import-medfind-inventory", help="Import verified CSV/JSON inventory into MedFind"
    )
    import_parser.add_argument("file_path", type=Path, help="Path to CSV or JSON file")

    subparsers.add_parser(
        "seed-dev-data", help="Seed synthetic development catalog data into MedFind"
    )

    args = parser.parse_args()
    try:
        result: dict[str, str] | dict[str, int]
        if args.command == "verify-doctor":
            result = asyncio.run(
                verify_doctor_command(
                    doctor_id=args.doctor_id,
                    approve=bool(args.approve),
                    notes=args.notes,
                )
            )
        elif args.command == "import-medfind-inventory":
            result = asyncio.run(import_medfind_inventory_command(file_path=args.file_path))
        elif args.command == "seed-dev-data":
            result = asyncio.run(seed_dev_data_command())
        else:
            raise ValueError(f"Unknown command: {args.command}")
    except (AppError, ValueError, RuntimeError) as exc:
        print(json.dumps({"error": str(exc)}), file=sys.stderr)
        sys.exit(1)
    print(json.dumps(result))


if __name__ == "__main__":
    main()
