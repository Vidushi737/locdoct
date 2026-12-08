"""Central ORM model registry so all entrypoints load full SQLAlchemy metadata."""

from app.db import files as _stored_files  # noqa: F401
from app.db import idempotency as _idempotency_models  # noqa: F401
from app.db import system_settings as _system_settings  # noqa: F401
from app.modules.appointments import models as _appointment_models  # noqa: F401
from app.modules.audit import models as _audit_models  # noqa: F401
from app.modules.auth import models as _auth_models  # noqa: F401
from app.modules.chambers import models as _chamber_models  # noqa: F401
from app.modules.doctors import models as _doctor_models  # noqa: F401
from app.modules.notifications import models as _notification_models  # noqa: F401
from app.modules.patients import models as _patient_models  # noqa: F401
from app.modules.scheduling import models as _scheduling_models  # noqa: F401
