FROM rust:1-bookworm AS build
WORKDIR /src
COPY fege-worker/Cargo.toml ./
COPY fege-worker/src ./src
RUN cargo build --release
FROM python:3.12-slim-bookworm
RUN pip install --no-cache-dir redis==8.0.0
COPY --from=build /src/target/release/fege /usr/local/bin/fege
COPY backend/services/fege_jobs.py /app/fege_jobs.py
USER 10001:10001
CMD ["python","/app/fege_jobs.py"]
