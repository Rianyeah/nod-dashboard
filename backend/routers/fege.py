import json
import os
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool
from security import require_permission
from services.fege_jobs import ROOT, QUEUE, connection, key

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
    (ROOT / job).mkdir(parents=True, mode=0o700)
    db = connection()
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
    return dict(state=meta["state"], offsets=[p.stat().st_size if p.exists() else 0 for p in files],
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
