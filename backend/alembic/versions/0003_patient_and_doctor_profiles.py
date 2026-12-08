"""Create stored_files and full Phase 3 patient & doctor profile tables.

Revision ID: 0003_patient_and_doctor_profiles
Revises: 0002_auth_and_audit
Create Date: 2026-12-08
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from app.db.types import GeographyPoint

revision: str = "0003_patient_and_doctor_profiles"
down_revision: str | Sequence[str] | None = "0002_auth_and_audit"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "stored_files",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("uploaded_by_user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("storage_backend", sa.String(length=32), nullable=False),
        sa.Column("storage_key", sa.Text(), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("mime_type", sa.String(length=128), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("sha256", sa.String(length=64), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["uploaded_by_user_id"],
            ["users.id"],
            name="fk_stored_files_uploaded_by_user_id_users",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_stored_files"),
        sa.UniqueConstraint("storage_key", name="uq_stored_files_storage_key"),
    )

    op.add_column("patients", sa.Column("date_of_birth", sa.Date(), nullable=True))
    op.add_column("patients", sa.Column("gender", sa.String(length=32), nullable=True))
    op.add_column("patients", sa.Column("blood_group", sa.String(length=8), nullable=True))
    op.add_column("patients", sa.Column("address_line1", sa.Text(), nullable=True))
    op.add_column("patients", sa.Column("city", sa.String(length=100), nullable=True))
    op.add_column("patients", sa.Column("postal_code", sa.String(length=20), nullable=True))
    op.add_column("patients", sa.Column("location", GeographyPoint(), nullable=True))
    op.add_column("patients", sa.Column("medical_history_summary", sa.Text(), nullable=True))
    op.create_index(
        "ix_patients_location",
        "patients",
        ["location"],
        unique=False,
        postgresql_using="gist",
    )

    op.create_table(
        "patient_allergies",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("patient_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("allergen", sa.String(length=160), nullable=False),
        sa.Column("reaction", sa.Text(), nullable=True),
        sa.Column("severity", sa.String(length=24), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "severity IS NULL OR severity IN ('MILD', 'MODERATE', 'SEVERE')",
            name="ck_patient_allergies_valid_allergy_severity",
        ),
        sa.ForeignKeyConstraint(
            ["patient_id"],
            ["patients.id"],
            name="fk_patient_allergies_patient_id_patients",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_patient_allergies"),
    )
    op.create_index(
        "ix_patient_allergies_patient_id", "patient_allergies", ["patient_id"], unique=False
    )

    op.create_table(
        "patient_emergency_contacts",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("patient_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("relationship", sa.String(length=80), nullable=False),
        sa.Column("phone", sa.String(length=20), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["patient_id"],
            ["patients.id"],
            name="fk_patient_emergency_contacts_patient_id_patients",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_patient_emergency_contacts"),
    )
    op.create_index(
        "ix_patient_emergency_contacts_patient_id",
        "patient_emergency_contacts",
        ["patient_id"],
        unique=False,
    )

    op.add_column(
        "doctors",
        sa.Column(
            "specialization",
            sa.String(length=120),
            nullable=False,
            server_default=sa.text("''"),
        ),
    )
    op.add_column("doctors", sa.Column("registration_number", sa.String(length=80), nullable=True))
    op.add_column(
        "doctors", sa.Column("registration_council", sa.String(length=120), nullable=True)
    )
    op.add_column(
        "doctors",
        sa.Column(
            "experience_years",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
    )
    op.add_column("doctors", sa.Column("bio", sa.Text(), nullable=True))
    op.add_column(
        "doctors", sa.Column("photo_file_id", postgresql.UUID(as_uuid=True), nullable=True)
    )
    op.add_column(
        "doctors", sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("doctors", sa.Column("verification_notes", sa.Text(), nullable=True))
    op.create_foreign_key(
        "fk_doctors_photo_file_id_stored_files",
        "doctors",
        "stored_files",
        ["photo_file_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_check_constraint(
        "ck_doctors_non_negative_experience_years",
        "doctors",
        "experience_years >= 0",
    )

    op.create_table(
        "doctor_qualifications",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("doctor_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("degree", sa.String(length=120), nullable=False),
        sa.Column("institution", sa.String(length=200), nullable=False),
        sa.Column("completion_year", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["doctor_id"],
            ["doctors.id"],
            name="fk_doctor_qualifications_doctor_id_doctors",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_doctor_qualifications"),
    )
    op.create_index(
        "ix_doctor_qualifications_doctor_id",
        "doctor_qualifications",
        ["doctor_id"],
        unique=False,
    )

    op.create_table(
        "doctor_verification_documents",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("doctor_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("file_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("document_type", sa.String(length=64), nullable=False),
        sa.Column(
            "submitted_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["doctor_id"],
            ["doctors.id"],
            name="fk_doctor_verification_documents_doctor_id_doctors",
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["file_id"],
            ["stored_files.id"],
            name="fk_doctor_verification_documents_file_id_stored_files",
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name="pk_doctor_verification_documents"),
    )
    op.create_index(
        "ix_doctor_verification_documents_doctor_id",
        "doctor_verification_documents",
        ["doctor_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_doctor_verification_documents_doctor_id",
        table_name="doctor_verification_documents",
    )
    op.drop_table("doctor_verification_documents")
    op.drop_index("ix_doctor_qualifications_doctor_id", table_name="doctor_qualifications")
    op.drop_table("doctor_qualifications")

    op.drop_constraint("ck_doctors_non_negative_experience_years", "doctors", type_="check")
    op.drop_constraint("fk_doctors_photo_file_id_stored_files", "doctors", type_="foreignkey")
    op.drop_column("doctors", "verification_notes")
    op.drop_column("doctors", "verified_at")
    op.drop_column("doctors", "photo_file_id")
    op.drop_column("doctors", "bio")
    op.drop_column("doctors", "experience_years")
    op.drop_column("doctors", "registration_council")
    op.drop_column("doctors", "registration_number")
    op.drop_column("doctors", "specialization")

    op.drop_index(
        "ix_patient_emergency_contacts_patient_id",
        table_name="patient_emergency_contacts",
    )
    op.drop_table("patient_emergency_contacts")
    op.drop_index("ix_patient_allergies_patient_id", table_name="patient_allergies")
    op.drop_table("patient_allergies")

    op.drop_index("ix_patients_location", table_name="patients")
    op.drop_column("patients", "medical_history_summary")
    op.drop_column("patients", "location")
    op.drop_column("patients", "postal_code")
    op.drop_column("patients", "city")
    op.drop_column("patients", "address_line1")
    op.drop_column("patients", "blood_group")
    op.drop_column("patients", "gender")
    op.drop_column("patients", "date_of_birth")

    op.drop_table("stored_files")
