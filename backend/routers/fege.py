import json
import os
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool
from security import require_permission
from services.fege_jobs import PRODUCTION, ROOT, QUEUE, connection, key

router = APIRouter(prefix="/fege")
admin = Depends(require_permission("management_data:write"))
CHUNK = 4 * 1024**2


class Batch(BaseModel):
    sizes: list[int]


def owned(db, job, actor):
    data = db.hgetall(key(job))
    if not data or data["owner"] != str(actor.id):
        raise HTTPException(404, "Job tidak ditemukan")
    return data


@router.post("")
def create(batch: Batch, actor=admin):
    if not 1 <= len(batch.sizes) <= 10 or any(not 0 < i <= 500 * 1024**2 for i in batch.sizes) or sum(batch.sizes) > 1024**3:
        raise HTTPException(422, "Ukuran atau jumlah file tidak sesuai")
    job = uuid4().hex
    db = connection()
    if PRODUCTION:
        import shutil
        if not ROOT.parent.is_dir():
            raise HTTPException(503, "Volume FEGE belum tersedia")
        try:
            ROOT.mkdir(mode=0o700)
        except FileExistsError:
            pass
        else:
            if os.getuid() == 0:
                os.chown(ROOT, 10001, 10001)
        if shutil.disk_usage(ROOT).free < 4 * sum(batch.sizes) + 2 * 1024**3:
            raise HTTPException(507, "Ruang penyimpanan sementara tidak cukup")
    (ROOT / job).mkdir(parents=True, mode=0o700)
    if PRODUCTION and os.getuid() == 0:
        os.chown(ROOT / job, 10001, 10001)
    db.hset(key(job), mapping=dict(owner=str(actor.id), state="uploading", sizes=json.dumps(batch.sizes)))
    db.expire(key(job), 86400)
    return {"job": job}


def append(job, actor, index, offset, chunk):
    db = connection()
    with db.lock(key(job)+":lock", timeout=30, blocking_timeout=5):
        meta = owned(db, job, actor)
        sizes = json.loads(meta["sizes"])
        if meta["state"] != "uploading" or not 0 <= index < len(sizes):
            raise HTTPException(409, "Job sudah diproses atau indeks salah")
        files = [ROOT / job.hex / f"{i}.csv" for i in range(len(sizes))]
        with files[index].open("ab") as f:
            if PRODUCTION and os.getuid() == 0:
                os.fchown(f.fileno(), 10001, 10001)
            if offset != f.tell() or offset + len(chunk) > sizes[index]:
                raise HTTPException(409, "Offset salah")
            f.write(chunk)
            f.flush()
            os.fsync(f.fileno())
        if all(f.is_file() and f.stat().st_size == size for f,size in zip(files,sizes)):
            with db.pipeline() as pipe:
                pipe.hset(key(job), "state", "queued").lpush(QUEUE, job.hex).execute()
    return {"offset": offset+len(chunk)}


@router.post("/{job}/chunks/{index}")
async def upload(job: UUID, index: int, offset: int, request: Request, actor=admin):
    buf = bytearray()
    async for part in request.stream():
        if len(buf)+len(part) > CHUNK:
            raise HTTPException(413, "Maksimum 4 MiB per bagian")
        buf.extend(part)
    if not buf:
        raise HTTPException(400, "Bagian kosong")
    return await run_in_threadpool(append, job, actor, index, offset, buf)


@router.get("/{job}")
def status(job: UUID, actor=admin):
    meta = owned(connection(), job, actor)
    files = [ROOT/job.hex/f"{i}.csv" for i in range(len(json.loads(meta["sizes"])))]
    return dict(production=PRODUCTION, state=meta["state"], offsets=[p.stat().st_size if p.exists() else 0 for p in files],
                audit=json.loads(meta.get("audit","null")), preview=json.loads(meta.get("preview","[]")))


@router.post("/{job}/cancel")
def cancel(job: UUID, actor=admin):
    db = connection()
    with db.lock(key(job)+":lock", timeout=30, blocking_timeout=5):
        if owned(db, job, actor)["state"] not in {"uploading","queued","running"}:
            raise HTTPException(409)
        db.hset(key(job),"state","cancelled")
    return {"state":"cancelled"}


@router.get("/{job}/files/{name}")
def download(job: UUID, name: str, actor=admin):
    meta = owned(connection(),job,actor)
    if meta["state"] != "review" or name not in {"fege.csv","review.csv"}:
        raise HTTPException(404)
    return FileResponse(ROOT/job.hex/UUID(meta["output"]).hex/name,filename=name,media_type="text/csv")

@router.post("/{job}/commit")
async def commit_batch(job: UUID, actor=admin, confirm: str = ""):
    if PRODUCTION and confirm != job.hex:
        raise HTTPException(409, "Konfirmasi batch produksi diperlukan")
    meta = await run_in_threadpool(owned, connection(), job, actor)
    if meta["state"] != "review":
        raise HTTPException(409, "Hasil belum tersedia")
    audit = json.loads(meta["audit"])
    if audit.get("policy") != 2 or any(v["missing_hours"] for v in audit["inputs"]):
        raise HTTPException(409, "Proses ulang CSV atau lengkapi jam kosong.")
    path = ROOT/job.hex/UUID(meta["output"]).hex/"fege.csv"
    if PRODUCTION:
        from database import engine
        import logging
        async with engine.begin() as db:
            # Start the driver transaction before using COPY on the raw connection.
            from sqlalchemy import text
            await db.execute(text("SELECT 1"))
            raw = await db.get_raw_connection()
            result = await merge_batch(raw.driver_connection, path, audit, "public.nop_sidoarjo_fege_hourly")
        logging.getLogger("uvicorn.error").info("FEGE commit job=%s actor=%s totals=%s", job.hex, actor.id, result)
        return result
    import asyncpg
    dsn = os.environ.get("FEGE_DEV_DATABASE_URL")
    if not dsn:
        raise HTTPException(503, "Database uji belum dikonfigurasi")
    conn = await asyncpg.connect(dsn, timeout=10, command_timeout=120)
    try:
        async with conn.transaction():
            return await merge_batch(conn, path, audit, "fege_dev.imported")
    finally:
        await conn.close()


async def merge_batch(conn, path, audit, table):
    if table not in {"public.nop_sidoarjo_fege_hourly", "fege_dev.imported"}:
        raise ValueError("Unsupported FEGE target")
    await conn.execute("SET LOCAL lock_timeout = '8s'")
    await conn.execute("SET LOCAL statement_timeout = '120s'")
    await conn.execute(f"CREATE TEMP TABLE stage (LIKE {table} INCLUDING INDEXES) ON COMMIT DROP")
    await conn.copy_to_table("stage", source=path, format="csv", header=True)
    if await conn.fetchval("SELECT count(*) FROM stage") != audit["ready"]:
        raise HTTPException(409, "Jumlah staging salah")
    await conn.execute(f"LOCK TABLE {table} IN SHARE ROW EXCLUSIVE MODE")
    updated = await conn.fetchval(f"""
        WITH changes AS (UPDATE {table} d SET
        tx_mean_mbps=s.tx_mean_mbps,
        rx_mean_mbps=s.rx_mean_mbps,
        tx_max_mbps=s.tx_max_mbps,
        rx_max_mbps=s.rx_max_mbps,
        period_capacity_min_mbps=s.period_capacity_min_mbps,
        period_capacity_max_mbps=s.period_capacity_max_mbps
        FROM stage s WHERE (s.site_id,s.measured_at,s.ne_name,s.port) =
        (d.site_id,d.measured_at,d.ne_name,d.port)
        AND ROW(s.*) IS DISTINCT FROM ROW(d.*) RETURNING 1)
        SELECT count(*) FROM changes""")
    inserted = await conn.fetchval(f"""
        WITH ins AS (INSERT INTO {table} SELECT * FROM stage
        ON CONFLICT (site_id, measured_at, ne_name, port) DO NOTHING RETURNING 1)
        SELECT count(*) FROM ins""")
    if await conn.fetchval(f"""SELECT EXISTS (
        SELECT 1 FROM stage s JOIN {table} d USING (site_id,measured_at,ne_name,port)
        WHERE ROW(s.*) IS DISTINCT FROM ROW(d.*))"""):
        raise HTTPException(409, "Konflik nilai. Transaksi dibatalkan.")
    return {"inserted": inserted, "updated": updated, "unchanged": audit["ready"]-inserted-updated}
