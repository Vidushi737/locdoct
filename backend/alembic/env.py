"""Async Alembic migration environment."""

import asyncio
from logging.config import fileConfig

from alembic import context
from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config

from app.core.config import get_settings
from app.db import files as stored_files  # noqa: F401
from app.db import idempotency as idempotency_models  # noqa: F401
from app.db import system_settings as system_settings_models  # noqa: F401
from app.db.base import Base
from app.modules.appointments import models as appointment_models  # noqa: F401
from app.modules.audit import models as audit_models  # noqa: F401
from app.modules.auth import models as auth_models  # noqa: F401
from app.modules.chambers import models as chamber_models  # noqa: F401
from app.modules.consultations import models as consultation_models  # noqa: F401
from app.modules.doctors import models as doctor_models  # noqa: F401
from app.modules.medfind import models as medfind_models  # noqa: F401
from app.modules.medical_records import models as medical_record_models  # noqa: F401
from app.modules.notifications import models as notification_models  # noqa: F401
from app.modules.patients import models as patient_models  # noqa: F401
from app.modules.prescriptions import models as prescription_models  # noqa: F401
from app.modules.scheduling import models as scheduling_models  # noqa: F401

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def get_database_url() -> str:
    """Resolve direct database URL (preferring DATABASE_URL_UNPOOLED for migrations)."""
    settings = get_settings()
    if settings.database_url_unpooled:
        return settings.database_url_unpooled
    if settings.database_url:
        return settings.database_url
    url = config.get_main_option("sqlalchemy.url")
    if not url:
        raise RuntimeError("DATABASE_URL or DATABASE_URL_UNPOOLED must be set to run migrations.")
    return url


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode."""
    context.configure(
        url=get_database_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Run migrations in 'online' mode using an async engine."""
    section = config.get_section(config.config_ini_section, {})
    section["sqlalchemy.url"] = get_database_url()
    connectable = async_engine_from_config(
        section,
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)
    await connectable.dispose()


def run_migrations_online() -> None:
    """Entrypoint for online migrations."""
    asyncio.run(run_async_migrations())


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
