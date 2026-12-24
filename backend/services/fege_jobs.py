"""Shared job protocol for the development API and single FEGE consumer."""
import csv
import json
import os
from pathlib import Path
import subprocess
import time
from uuid import UUID, uuid4

from redis import Redis

ROOT = Path(os.environ.get("FEGE_DIR", "/data/fege"))
QUEUE = "nod:dev:fege:queue"
ACTIVE = QUEUE + ":active"


def connection():
    return Redis.from_url(os.environ["FEGE_REDIS_URL"], decode_responses=True,
                          socket_connect_timeout=4, socket_timeout=10)


def key(job):
    return QUEUE + ":" + UUID(str(job)).hex


def run_one(db, job):
    folder = ROOT / UUID(job).hex
    meta = db.hgetall(key(job))
    if meta.get("state") not in {"queued", "running"}:
        db.lrem(ACTIVE, 1, job)
        return
    db.hset(key(job), "state", "running")
    attempt = uuid4().hex
    out = folder / attempt
    try:
        files = [folder / f"{i}.csv" for i in range(len(json.loads(meta["sizes"])))]
        cmd = [os.getenv("FEGE_BIN", "/usr/local/bin/fege"), out, *files]
        with subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE) as proc:
            try:
                deadline = time.monotonic() + 1800
                while proc.poll() is None:
                    if db.hget(key(job), "state") != "running" or time.monotonic() > deadline:
                        raise RuntimeError("stopped")
                    time.sleep(0.3)
                if proc.returncode:
                    raise ValueError("invalid export")
            finally:
                if proc.poll() is None:
                    proc.kill()
        audit = json.loads((out / "audit.json").read_text())
        with (out / "fege.csv").open(newline="") as f:
            from itertools import islice
            preview = list(islice(csv.DictReader(f), 25))
        result = dict(state="review", audit=json.dumps(audit), preview=json.dumps(preview), output=attempt)
    except (OSError, ValueError, RuntimeError, csv.Error) as exc:
        result = dict(state="failed", error=type(exc).__name__)
    with db.lock(key(job) + ":lock", timeout=30, blocking_timeout=10):
        with db.pipeline() as pipe:
            if db.hget(key(job), "state") == "running":
                pipe.hset(key(job), mapping=result)
            pipe.lrem(ACTIVE, 1, job)
            pipe.execute()


if __name__ == "__main__":
    db = connection()
    # One replica. Resume an interrupted attempt before consuming new jobs.
    while True:
        pending = db.lindex(ACTIVE, 0) or db.brpoplpush(QUEUE, ACTIVE, timeout=4)
        if pending:
            run_one(db, pending)
