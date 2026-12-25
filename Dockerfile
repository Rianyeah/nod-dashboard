# Stage 1: Build frontend
FROM node:22-alpine AS frontend-build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
ARG VITE_MAPBOX_TOKEN
ENV VITE_MAPBOX_TOKEN=$VITE_MAPBOX_TOKEN
RUN case "$VITE_MAPBOX_TOKEN" in \
      pk.*) ;; \
      "") echo "ERROR: VITE_MAPBOX_TOKEN is missing. Configure GitHub Actions repository variable VITE_MAPBOX_TOKEN." >&2; exit 1 ;; \
      *) echo "ERROR: VITE_MAPBOX_TOKEN must be a public token starting with pk. Configure GitHub Actions repository variable VITE_MAPBOX_TOKEN." >&2; exit 1 ;; \
    esac
RUN VITE_FEGE_ENABLED=1 npm run build

# Stage 2: Python backend + serve frontend dist
FROM python:3.12-slim
WORKDIR /app
ARG GIT_SHA=unknown
ARG GIT_SOURCE=https://github.com/Rianyeah/nod-dashboard
LABEL org.opencontainers.image.source=$GIT_SOURCE \
      org.opencontainers.image.revision=$GIT_SHA

# Install Python dependencies
COPY backend/requirements.lock ./
RUN pip install --no-cache-dir --require-hashes -r requirements.lock

# Copy backend
COPY backend/ ./backend/
RUN NOD_IMAGE_BUILD=1 python backend/disable_imagemath.py

# Copy frontend build output
COPY --from=frontend-build /app/frontend/dist ./frontend/dist

WORKDIR /app/backend

ENV FEGE_MODE=production \
    FEGE_DIR=/run/nod-fege/batches/jobs \
    FEGE_REDIS_URL=unix:///run/nod-fege/queue/redis.sock?protocol=2
EXPOSE 8000

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
