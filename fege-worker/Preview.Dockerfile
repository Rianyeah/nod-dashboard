FROM python:3.12-slim
WORKDIR /app/backend
COPY backend/requirements.lock ./
RUN pip install --no-cache-dir --require-hashes -r requirements.lock
COPY backend/config.py backend/database.py backend/runtime_compat.py backend/user_store.py backend/security.py backend/capture_tokens.py ./
COPY backend/routers/fege.py routers/fege.py
COPY backend/services/fege_jobs.py services/fege_jobs.py
COPY fege-worker/preview.py ./
COPY frontend/dist /app/frontend/dist
USER 10001:10001
EXPOSE 8000
CMD ["uvicorn","preview:app","--host","0.0.0.0","--port","8000"]
