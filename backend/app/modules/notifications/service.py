"""Business logic for in-app notifications, outbox draining, retries, and reminders."""

import logging
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, cast

from sqlalchemy import CursorResult, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import NotFoundError
from app.modules.appointments.models import Appointment
from app.modules.auth.models import User
from app.modules.consultations.models import Consultation
from app.modules.doctors.models import Doctor
from app.modules.notifications.channels import EmailChannel, SmtpEmailChannel
from app.modules.notifications.models import Notification, NotificationOutbox
from app.modules.notifications.outbox import enqueue_outbox_event
from app.modules.notifications.schemas import NotificationOut
from app.modules.patients.models import Patient

logger = logging.getLogger(__name__)
DEFAULT_MAX_OUTBOX_ATTEMPTS = 5


def _render_event(event_type: str, payload: dict[str, Any]) -> tuple[str, str]:
    """Map domain outbox event types into user-readable title and body."""
    if event_type == "AppointmentRequested":
        return (
            "New appointment request",
            f"A patient requested an appointment slot starting {payload.get('slot_start', '')}.",
        )
    if event_type == "AppointmentConfirmed":
        return (
            "Appointment confirmed",
            f"Your appointment for {payload.get('slot_start', '')} has been confirmed.",
        )
    if event_type == "AppointmentRejected":
        return (
            "Appointment declined",
            "The doctor could not accept your appointment request. Please pick another slot.",
        )
    if event_type == "AppointmentCancelled":
        return (
            "Appointment cancelled",
            "An appointment in your schedule was cancelled.",
        )
    if event_type == "AppointmentRescheduled":
        return (
            "Appointment rescheduled",
            "An appointment reschedule update was recorded.",
        )
    if event_type == "AppointmentReminder24h":
        return (
            "Upcoming appointment tomorrow",
            f"Reminder: You have a confirmed appointment at {payload.get('slot_start', '')}.",
        )
    if event_type == "AppointmentReminder2h":
        return (
            "Appointment in ~2 hours",
            f"Reminder: Your appointment starts soon at {payload.get('slot_start', '')}.",
        )
    if event_type == "PrescriptionIssued":
        return (
            "New digital prescription",
            f"Dr. {payload.get('doctor_name', 'your doctor')} issued prescription "
            f"#{payload.get('prescription_number', '')}.",
        )
    if event_type == "PrescriptionAmended":
        return (
            "Prescription updated",
            f"Prescription #{payload.get('prescription_number', '')} was amended "
            f"(v{payload.get('version', '')}).",
        )
    if event_type == "ConsultationFollowUpReminder":
        return (
            "Follow-up reminder",
            f"Follow-up recommended on {payload.get('follow_up_date', '')}.",
        )
    if event_type == "MedicineEnquirySent":
        return (
            "Medicine enquiry sent",
            f"Enquiry for {payload.get('medicine_name', 'medicine')} sent to "
            f"{payload.get('pharmacy_name', 'pharmacy')}.",
        )
    return (event_type, "You have a new notification update.")


async def _resolve_recipient_user_ids(
    db: AsyncSession, *, event_type: str, payload: dict[str, Any]
) -> list[uuid.UUID]:
    recipient_ids: list[uuid.UUID] = []
    if event_type in ("AppointmentRequested",):
        raw_doc_user = payload.get("doctor_user_id")
        if raw_doc_user:
            recipient_ids.append(uuid.UUID(str(raw_doc_user)))
        elif payload.get("doctor_id"):
            doc = (
                await db.execute(
                    select(Doctor.user_id).where(Doctor.id == uuid.UUID(str(payload["doctor_id"])))
                )
            ).scalar_one_or_none()
            if doc:
                recipient_ids.append(doc)
        return recipient_ids

    if event_type == "AppointmentCancelled":
        for key in ("recipient_user_id", "doctor_user_id", "patient_user_id"):
            val = payload.get(key)
            if val:
                recipient_ids.append(uuid.UUID(str(val)))
        if not recipient_ids and payload.get("patient_id"):
            pat = (
                await db.execute(
                    select(Patient.user_id).where(
                        Patient.id == uuid.UUID(str(payload["patient_id"]))
                    )
                )
            ).scalar_one_or_none()
            if pat:
                recipient_ids.append(pat)
        return list(dict.fromkeys(recipient_ids))

    raw_pat_user = payload.get("patient_user_id")
    if raw_pat_user:
        recipient_ids.append(uuid.UUID(str(raw_pat_user)))
    elif payload.get("patient_id"):
        pat = (
            await db.execute(
                select(Patient.user_id).where(Patient.id == uuid.UUID(str(payload["patient_id"])))
            )
        ).scalar_one_or_none()
        if pat:
            recipient_ids.append(pat)
    return recipient_ids


async def process_outbox_batch(
    db: AsyncSession,
    *,
    settings: Settings,
    email_channel: EmailChannel | None = None,
    max_attempts: int = DEFAULT_MAX_OUTBOX_ATTEMPTS,
    limit: int = 20,
) -> int:
    """Drain due PENDING/FAILED outbox items with FOR UPDATE SKIP LOCKED and exponential backoff."""
    now = datetime.now(UTC)
    stmt = (
        select(NotificationOutbox)
        .where(
            NotificationOutbox.status.in_(("PENDING", "FAILED")),
            NotificationOutbox.next_attempt_at <= now,
        )
        .order_by(NotificationOutbox.next_attempt_at.asc())
        .limit(limit)
        .with_for_update(skip_locked=True)
    )
    items = (await db.execute(stmt)).scalars().all()
    if not items:
        return 0

    mailer = email_channel or SmtpEmailChannel(settings)
    processed = 0
    for item in items:
        title, body = _render_event(item.event_type, item.payload)
        recipients = await _resolve_recipient_user_ids(
            db, event_type=item.event_type, payload=item.payload
        )
        try:
            for user_id in recipients:
                db.add(
                    Notification(
                        user_id=user_id,
                        event_type=item.event_type,
                        title=title,
                        body=body,
                        data=dict(item.payload),
                    )
                )
            if item.channel == "EMAIL" and recipients:
                emails = (
                    await db.execute(select(User.email).where(User.id.in_(recipients)))
                ).scalars().all()
                for email_addr in emails:
                    await mailer.send_email(to_email=email_addr, subject=title, body=body)

            item.status = "SENT"
            item.sent_at = now
            item.last_error = None
            processed += 1
        except Exception as exc:  # noqa: BLE001
            item.attempts += 1
            item.last_error = f"{exc.__class__.__name__}: {exc}"
            if item.attempts >= max_attempts:
                item.status = "DEAD"
            else:
                item.status = "FAILED"
                backoff_seconds = min(3600, 30 * (2 ** (item.attempts - 1)))
                item.next_attempt_at = now + timedelta(seconds=backoff_seconds)
            logger.warning(
                "Outbox delivery failed id=%s attempts=%d status=%s err=%s",
                item.id,
                item.attempts,
                item.status,
                item.last_error,
            )

    await db.commit()
    return processed


async def enqueue_due_reminders(db: AsyncSession, *, now: datetime | None = None) -> int:
    """Enqueue deduped 24h/2h appointment reminders and follow-up reminders."""
    ref = now or datetime.now(UTC)
    enqueued = 0

    rows = (
        await db.execute(
            select(
                Appointment.id,
                Appointment.patient_id,
                Appointment.doctor_id,
                func.lower(Appointment.slot_range).label("start_at"),
            ).where(
                Appointment.status == "CONFIRMED",
                func.lower(Appointment.slot_range) > ref,
                func.lower(Appointment.slot_range) <= ref + timedelta(hours=24),
            )
        )
    ).all()

    for appt_id, patient_id, doctor_id, start_at in rows:
        delta = start_at - ref
        windows: list[tuple[str, str]] = [("24h", "AppointmentReminder24h")]
        if delta <= timedelta(hours=2):
            windows.append(("2h", "AppointmentReminder2h"))
        for label, event_type in windows:
            idem_key = f"appt:{appt_id}:rem:{label}"
            exists = (
                await db.execute(
                    select(NotificationOutbox.id).where(
                        NotificationOutbox.idempotency_key == idem_key
                    )
                )
            ).first()
            if exists is None:
                enqueue_outbox_event(
                    db,
                    event_type=event_type,
                    idempotency_key=idem_key,
                    payload={
                        "appointment_id": str(appt_id),
                        "patient_id": str(patient_id),
                        "doctor_id": str(doctor_id),
                        "slot_start": start_at.isoformat(),
                    },
                )
                enqueued += 1

    tomorrow = (ref + timedelta(days=1)).date()
    followups = (
        await db.execute(
            select(Consultation).where(
                Consultation.follow_up_date.is_not(None),
                Consultation.follow_up_date == tomorrow,
            )
        )
    ).scalars().all()
    for consult in followups:
        assert consult.follow_up_date is not None
        idem_key = f"consult:{consult.id}:followup:{consult.follow_up_date.isoformat()}"
        exists = (
            await db.execute(
                select(NotificationOutbox.id).where(
                    NotificationOutbox.idempotency_key == idem_key
                )
            )
        ).first()
        if exists is None:
            enqueue_outbox_event(
                db,
                event_type="ConsultationFollowUpReminder",
                idempotency_key=idem_key,
                payload={
                    "consultation_id": str(consult.id),
                    "patient_id": str(consult.patient_id),
                    "follow_up_date": consult.follow_up_date.isoformat(),
                },
            )
            enqueued += 1

    if enqueued > 0:
        await db.commit()
    return enqueued


async def list_user_notifications(
    db: AsyncSession, *, user: User, limit: int = 50
) -> list[NotificationOut]:
    rows = (
        await db.execute(
            select(Notification)
            .where(Notification.user_id == user.id)
            .order_by(Notification.created_at.desc())
            .limit(min(max(limit, 1), 100))
        )
    ).scalars().all()
    return [NotificationOut.model_validate(row) for row in rows]


async def get_unread_count(db: AsyncSession, *, user: User) -> int:
    count = (
        await db.execute(
            select(func.count(Notification.id)).where(
                Notification.user_id == user.id,
                Notification.read_at.is_(None),
            )
        )
    ).scalar_one()
    return int(count or 0)


async def mark_notification_read(
    db: AsyncSession, *, user: User, notification_id: uuid.UUID
) -> NotificationOut:
    item = (
        await db.execute(
            select(Notification).where(
                Notification.id == notification_id,
                Notification.user_id == user.id,
            )
        )
    ).scalar_one_or_none()
    if item is None:
        raise NotFoundError(code="NOTIFICATION_NOT_FOUND", message="Notification not found.")
    if item.read_at is None:
        item.read_at = datetime.now(UTC)
        await db.commit()
        await db.refresh(item)
    return NotificationOut.model_validate(item)


async def mark_all_notifications_read(db: AsyncSession, *, user: User) -> int:
    now = datetime.now(UTC)
    res = cast(
        CursorResult[Any],
        await db.execute(
            update(Notification)
            .where(Notification.user_id == user.id, Notification.read_at.is_(None))
            .values(read_at=now)
        ),
    )
    await db.commit()
    return int(res.rowcount or 0)
