# The backend: FastAPI under uvicorn, installed from uv.lock (design §17).
FROM python:3.14-slim

# uv, pinned to the laptop's version.
COPY --from=ghcr.io/astral-sh/uv:0.12.19 /uv /usr/local/bin/uv

WORKDIR /app

# Use the image's Python instead of downloading one, compile bytecode at install for a faster
# start, and copy packages into the venv (the cache mount below is a separate filesystem, so
# uv's default hard links can't reach it). PYTHONUNBUFFERED makes print and access logs show up
# in `docker compose logs` at once.
ENV UV_PYTHON_DOWNLOADS=never \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PYTHONUNBUFFERED=1

# Dependencies first, so Docker reuses this layer until pyproject.toml or uv.lock changes.
# uv's download cache lives in a build cache mount: rebuilds reuse it, and the image doesn't
# carry it.
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev

COPY alembic.ini docker-entrypoint.sh ./
COPY alembic ./alembic
COPY app ./app

ENV PATH="/app/.venv/bin:$PATH"

# Run as a user with no special rights, so a hole in the app can't change the image's files.
RUN useradd --system --no-create-home app
USER app

EXPOSE 8000
ENTRYPOINT ["./docker-entrypoint.sh"]
