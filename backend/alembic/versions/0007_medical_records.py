"""Create medical_records, medical_files, and medical_record_access_logs tables.

Revision ID: 0007_medical_records
Revises: 0006_consultations_and_prescriptions
Create Date: 2026-12-09
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0007_medical_records"
down_revision: str | Sequence[str] | None = "0006_consultations_rx"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "medical_records",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("patient_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("record_type", sa.String(length=32), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("recorded_by_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "source", sa.String(length=32), nullable=False, server_default="PATIENT_UPLOAD"
        ),
        sa.Column("is_private", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column(
            "shared_with_doctor_ids",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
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
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "record_type IN ('LAB_REPORT', 'PRESCRIPTION', 'IMAGING', "
            "'DISCHARGE_SUMMARY', 'CLINICAL_NOTE', 'OTHER')",
            name="ck_medical_records_valid_medical_record_type",
        ),
        sa.CheckConstraint(
            "source IN ('PATIENT_UPLOAD', 'CONSULTATION')",
            name="ck_medical_records_valid_medical_record_source",
        ),
        sa.ForeignKeyConstraint(["patient_id"], ["patients.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["recorded_by_user_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id", name="pk_medical_records"),
    )
    op.create_index("ix_medical_records_patient_id", "medical_records", ["patient_id"])

    op.create_table(
        "medical_files",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("record_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("stored_file_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("uploaded_by_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["record_id"], ["medical_records.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["stored_file_id"], ["stored_files.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["uploaded_by_user_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id", name="pk_medical_files"),
    )
    op.create_index("ix_medical_files_record_id", "medical_files", ["record_id"])

    op.create_table(
        "medical_record_access_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("record_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("file_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("accessor_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("action", sa.String(length=16), nullable=False),
        sa.Column("ip_address", postgresql.INET(), nullable=True),
        sa.Column(
            "accessed_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "action IN ('VIEW', 'DOWNLOAD', 'UPLOAD', 'DELETE')",
            name="ck_medical_record_access_logs_valid_record_access_action",
        ),
        sa.ForeignKeyConstraint(["accessor_user_id"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["file_id"], ["medical_files.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["record_id"], ["medical_records.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_medical_record_access_logs"),
    )
    op.create_index(
        "ix_medical_record_access_logs_record_id",
        "medical_record_access_logs",
        ["record_id"],
    )
    op.create_index(
        "ix_medical_record_access_logs_accessor",
        "medical_record_access_logs",
        ["accessor_user_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_medical_record_access_logs_accessor",
        table_name="medical_record_access_logs",
    )
    op.drop_index(
        "ix_medical_record_access_logs_record_id",
        table_name="medical_record_access_logs",
    )
    op.drop_table("medical_record_access_logs")
    op.drop_index("ix_medical_files_record_id", table_name="medical_files")
    op.drop_table("medical_files")
    op.drop_index("ix_medical_records_patient_id", table_name="medical_records")
    op.drop_table("medical_records")
