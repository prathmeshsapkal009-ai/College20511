FROM node:22-bookworm-slim AS dashboard
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
ENV VITE_GATEWAY=true
RUN npm test && npm run build

FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 \
    HOME=/app LOCALAPPDATA=/app/.config
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -g 10001 sentinel && useradd -M -u 10001 -g sentinel sentinel \
    && install -d -m 0700 -o sentinel -g sentinel /app/runtime
COPY deploy/requirements.lock /tmp/requirements.lock
RUN pip install --no-cache-dir --only-binary=:all: -r /tmp/requirements.lock && pip check
COPY deploy/postgres.lock /tmp/postgres.lock
RUN pip install --no-cache-dir --only-binary=:all: -r /tmp/postgres.lock && pip check
COPY backend/ ./backend/
COPY ml_engine/ ./ml_engine/
COPY models/ ./models/
COPY --from=dashboard /ui/dist/ ./frontend/dist/
USER 10001:10001
RUN python -c "from backend.pipeline import MODEL; print('Loaded model', MODEL['version'])"
EXPOSE 8000
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--no-access-log", "--no-proxy-headers"]
