# Single-origin Engage deployment: React SPA + FastAPI + WebSockets.
FROM node:22-slim AS frontend
WORKDIR /frontend
COPY src/messaging_frontend/package.json ./
RUN npm install --no-audit --no-fund
COPY src/messaging_frontend/ ./
# Avoid the local-only dfx prebuild hook.
RUN npx vite build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    FRONTEND_DIST=/app/static
WORKDIR /app

COPY backend/pyproject.toml backend/README.md ./
COPY backend/app ./app
COPY backend/alembic ./alembic
COPY backend/alembic.ini ./
COPY backend/entrypoint.sh ./entrypoint.sh
RUN pip install --no-cache-dir . && chmod +x ./entrypoint.sh

COPY --from=frontend /frontend/dist ./static

EXPOSE 10000
CMD ["./entrypoint.sh"]
