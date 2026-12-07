#!/bin/sh
# Migrate the database, then start the server. Running migrations here is safe with one backend
# instance; several instances would need a separate migration step (design §17).
set -e

alembic upgrade head

# --proxy-headers trusts X-Forwarded-For and X-Forwarded-Proto from any sender. That's safe only
# because this container publishes no port, so Caddy is the only thing that can reach it.
# One worker: reviewer email runs as an in-process background task (design §11, §17).
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 \
    --proxy-headers --forwarded-allow-ips="*" --workers 1
