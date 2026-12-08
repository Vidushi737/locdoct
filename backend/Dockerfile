# syntax=docker/dockerfile:1

FROM python:3.12-slim AS builder

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /build

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

COPY pyproject.toml ./
RUN python -m venv /opt/venv \
    && /opt/venv/bin/pip install --upgrade pip \
    && /opt/venv/bin/pip install .

FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/opt/venv/bin:$PATH" \
    PORT=8000

RUN groupadd --gid 10001 locdoct \
    && useradd --uid 10001 --gid 10001 --create-home --shell /bin/sh locdoct \
    && mkdir -p /var/lib/locdoct/storage \
    && chown -R locdoct:locdoct /var/lib/locdoct

WORKDIR /app

COPY --from=builder /opt/venv /opt/venv
COPY --chown=locdoct:locdoct alembic.ini ./
COPY --chown=locdoct:locdoct alembic ./alembic
COPY --chown=locdoct:locdoct app ./app
COPY --chown=locdoct:locdoct start.sh ./start.sh

USER locdoct

EXPOSE 8000

# Most PaaS providers inject PORT; Docker Compose keeps the default 8000.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
