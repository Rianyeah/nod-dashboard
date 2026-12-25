FROM python:3.12-slim
RUN pip install --no-cache-dir redis==8.0.0
COPY fege /usr/local/bin/fege
COPY fege_jobs.py /app/fege_jobs.py
USER 10001:10001
CMD ["python","/app/fege_jobs.py"]
