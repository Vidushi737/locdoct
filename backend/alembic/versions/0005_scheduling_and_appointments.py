"""Create scheduling, appointments, idempotency, system_settings, and outbox tables.

Revision ID: 0005_scheduling_and_appointments
Revises: 0004_chambers
Create Date: 2026-12-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0005_scheduling_and_appointments"
down_revision: str | Sequence[str] | None = "0004_chambers"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "system_settings",
        sa.Column("key", sa.String(length=100), nullable=False),
        sa.Column("value", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.PrimaryKeyConstraint("key", name="pk_system_settings"),
    )

    op.execute(
        """
        INSERT INTO system_settings (key, value, description)
        VALUES
          ('booking_min_lead_minutes', '30'::jsonb, 'Minimum lead time before slot start for patient booking'),
          ('booking_max_advance_days', '30'::jsonb, 'Maximum advance days open for patient booking'),
          ('cancellation_min_hours', '2'::jsonb, 'Minimum hours before appointment start a patient can cancel'),
          ('reminder_offsets_minutes', '[1440, 120]'::jsonb, 'Appointment reminder offsets before start time')
        ON CONFLICT (key) DO NOTHING;
        """
    )

    op.create_table(
        "chamber_schedules",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("chamber_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("weekday", sa.SmallInteger(), nullable=False),
        sa.Column("open_time", sa.Time(), nullable=False),
        sa.Column("close_time", sa.Time(), nullable=False),
        sa.Column("slot_duration_override_minutes", sa.Integer(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("weekday BETWEEN 0 AND 6", name="ck_chamber_schedules_valid_weekday"),
        sa.CheckConstraint(
            "close_time > open_time", name="ck_chamber_schedules_close_after_open"
        ),
        sa.CheckConstraint(
            "slot_duration_override_minutes IS NULL OR slot_duration_override_minutes BETWEEN 5 AND 240",
            name="ck_chamber_schedules_valid_slot_duration_override",
        ),
        sa.ForeignKeyConstraint(
            ["chamber_id"],
            ["chambers.id"],
            name="fk_chamber_schedules_chamber_id_chambers",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_chamber_schedules"),
    )
    op.create_index(
        "ix_chamber_schedules_chamber_id", "chamber_schedules", ["chamber_id"], unique=False
    )

    op.create_table(
        "chamber_breaks",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("schedule_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("start_time", sa.Time(), nullable=False),
        sa.Column("end_time", sa.Time(), nullable=False),
        sa.Column("label", sa.String(length=80), nullable=True),
        sa.CheckConstraint("end_time > start_time", name="ck_chamber_breaks_end_after_start"),
        sa.ForeignKeyConstraint(
            ["schedule_id"],
            ["chamber_schedules.id"],
            name="fk_chamber_breaks_schedule_id_chamber_schedules",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_chamber_breaks"),
    )
    op.create_index(
        "ix_chamber_breaks_schedule_id", "chamber_breaks", ["schedule_id"], unique=False
    )

    op.create_table(
        "doctor_leaves",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("doctor_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("chamber_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "end_date >= start_date", name="ck_doctor_leaves_end_date_after_start_date"
        ),
        sa.ForeignKeyConstraint(
            ["chamber_id"],
            ["chambers.id"],
            name="fk_doctor_leaves_chamber_id_chambers",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["doctor_id"],
            ["doctors.id"],
            name="fk_doctor_leaves_doctor_id_doctors",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_doctor_leaves"),
    )
    op.create_index("ix_doctor_leaves_doctor_id", "doctor_leaves", ["doctor_id"], unique=False)

    op.create_table(
        "appointment_slots",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("chamber_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("slot_range", postgresql.TSTZRANGE(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="OPEN"),
        sa.Column("updated_by_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "status IN ('OPEN', 'CLOSED', 'BOOKED')", name="ck_appointment_slots_valid_slot_status"
        ),
        postgresql.ExcludeConstraint(
            ("chamber_id", "="),
            ("slot_range", "&&"),
            name="ex_appointment_slots_no_overlap",
            using="gist",
        ),
        sa.ForeignKeyConstraint(
            ["chamber_id"],
            ["chambers.id"],
            name="fk_appointment_slots_chamber_id_chambers",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["updated_by_user_id"],
            ["users.id"],
            name="fk_appointment_slots_updated_by_user_id_users",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_appointment_slots"),
    )
    op.create_index(
        "ix_appointment_slots_chamber_id", "appointment_slots", ["chamber_id"], unique=False
    )

    op.create_table(
        "appointments",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("patient_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("doctor_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("chamber_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("slot_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("slot_range", postgresql.TSTZRANGE(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="PENDING"),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("cancellation_reason", sa.Text(), nullable=True),
        sa.Column("idempotency_key", sa.String(length=128), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "status IN ('PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED', 'NO_SHOW')",
            name="ck_appointments_valid_appointment_status",
        ),
        postgresql.ExcludeConstraint(
            ("chamber_id", "="),
            ("slot_range", "&&"),
            where=sa.text("status IN ('PENDING', 'CONFIRMED')"),
            name="ex_appointments_active_slot_no_overlap",
            using="gist",
        ),
        sa.ForeignKeyConstraint(
            ["chamber_id"],
            ["chambers.id"],
            name="fk_appointments_chamber_id_chambers",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["doctor_id"],
            ["doctors.id"],
            name="fk_appointments_doctor_id_doctors",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["patient_id"],
            ["patients.id"],
            name="fk_appointments_patient_id_patients",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["slot_id"],
            ["appointment_slots.id"],
            name="fk_appointments_slot_id_appointment_slots",
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_appointments"),
    )
    op.create_index(
        "ix_appointments_patient_status", "appointments", ["patient_id", "status"], unique=False
    )
    op.create_index(
        "ix_appointments_doctor_status", "appointments", ["doctor_id", "status"], unique=False
    )
    op.create_index("ix_appointments_chamber_id", "appointments", ["chamber_id"], unique=False)

    op.create_table(
        "appointment_status_history",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("appointment_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("from_status", sa.String(length=24), nullable=True),
        sa.Column("to_status", sa.String(length=24), nullable=False),
        sa.Column("from_slot_range", postgresql.TSTZRANGE(), nullable=True),
        sa.Column("to_slot_range", postgresql.TSTZRANGE(), nullable=True),
        sa.Column("actor_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(
            ["actor_user_id"],
            ["users.id"],
            name="fk_appointment_status_history_actor_user_id_users",
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["appointment_id"],
            ["appointments.id"],
            name="fk_appointment_status_history_appointment_id_appointments",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_appointment_status_history"),
    )
    op.create_index(
        "ix_appointment_status_history_appointment_id",
        "appointment_status_history",
        ["appointment_id"],
        unique=False,
    )

    op.create_table(
        "appointment_reschedule_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("appointment_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("requested_by_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("proposed_slot_range", postgresql.TSTZRANGE(), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="PENDING"),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')",
            name="ck_appointment_reschedule_requests_valid_reschedule_request_status",
        ),
        sa.ForeignKeyConstraint(
            ["appointment_id"],
            ["appointments.id"],
            name="fk_appointment_reschedule_requests_appointment_id_appointments",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["requested_by_user_id"],
            ["users.id"],
            name="fk_appointment_reschedule_requests_requested_by_user_id_users",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_appointment_reschedule_requests"),
    )
    op.create_index(
        "ix_appointment_reschedule_requests_appointment_id",
        "appointment_reschedule_requests",
        ["appointment_id"],
        unique=False,
    )

    op.create_table(
        "idempotency_keys",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("endpoint", sa.String(length=128), nullable=False),
        sa.Column("key", sa.String(length=128), nullable=False),
        sa.Column("request_hash", sa.String(length=64), nullable=False),
        sa.Column("response_status", sa.Integer(), nullable=False),
        sa.Column("response_body", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name="fk_idempotency_keys_user_id_users", ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name="pk_idempotency_keys"),
        sa.UniqueConstraint("user_id", "endpoint", "key", name="uq_idempotency_keys_user_endpoint_key"),
    )

    op.create_table(
        "notification_outbox",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("channel", sa.String(length=16), nullable=False, server_default="IN_APP"),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="PENDING"),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "next_attempt_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("idempotency_key", sa.String(length=160), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "channel IN ('IN_APP', 'EMAIL', 'SMS')",
            name="ck_notification_outbox_valid_outbox_channel",
        ),
        sa.CheckConstraint(
            "status IN ('PENDING', 'SENT', 'FAILED', 'DEAD')",
            name="ck_notification_outbox_valid_outbox_status",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_notification_outbox"),
        sa.UniqueConstraint("idempotency_key", name="uq_notification_outbox_idempotency_key"),
    )
    op.create_index(
        "ix_notification_outbox_status_next_attempt",
        "notification_outbox",
        ["status", "next_attempt_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_notification_outbox_status_next_attempt", table_name="notification_outbox")
    op.drop_table("notification_outbox")
    op.drop_table("idempotency_keys")
    op.drop_index(
        "ix_appointment_reschedule_requests_appointment_id",
        table_name="appointment_reschedule_requests",
    )
    op.drop_table("appointment_reschedule_requests")
    op.drop_index(
        "ix_appointment_status_history_appointment_id",
        table_name="appointment_status_history",
    )
    op.drop_table("appointment_status_history")
    op.drop_index("ix_appointments_chamber_id", table_name="appointments")
    op.drop_index("ix_appointments_doctor_status", table_name="appointments")
    op.drop_index("ix_appointments_patient_status", table_name="appointments")
    op.drop_table("appointments")
    op.drop_index("ix_appointment_slots_chamber_id", table_name="appointment_slots")
    op.drop_table("appointment_slots")
    op.drop_index("ix_doctor_leaves_doctor_id", table_name="doctor_leaves")
    op.drop_table("doctor_leaves")
    op.drop_index("ix_chamber_breaks_schedule_id", table_name="chamber_breaks")
    op.drop_table("chamber_breaks")
    op.drop_index("ix_chamber_schedules_chamber_id", table_name="chamber_schedules")
    op.drop_table("chamber_schedules")
    op.drop_table("system_settings")
