"""Standalone FEGE acceptance instance. No NOD production routers or users."""
import os
import secrets
import time
from collections import deque
from types import SimpleNamespace

from argon2 import PasswordHasher
from fastapi import FastAPI, Depends, Request, Response, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

# The shared UserStore types import the dashboard DB module. It must never use production.
os.environ["DATABASE_URL"] = "postgresql+asyncpg://unused@127.0.0.1:1/unused"
from security import SESSION_COOKIE_NAME, SessionManager, require_dashboard_session, verify_browser_origin
from user_store import AppUser, password_is_valid
from routers.fege import router

host="nod-dev.mtii.web.id"
app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
app.add_middleware(TrustedHostMiddleware,allowed_hosts=[host,"127.0.0.1","localhost"])
settings=SimpleNamespace(public_app_origin="https://"+host,dashboard_session_secret=secrets.token_urlsafe(48),dashboard_session_ttl_seconds=3600)
app.state.security_settings=settings
app.state.session_manager=SessionManager(settings)
password=os.environ.pop("FEGE_TEST_PASSWORD")
if len(password)<20:
    raise RuntimeError("Set a dedicated test secret of at least 20 characters")
account=AppUser(id="fege-dev",username="fege-tester",role="data_admin",password_hash=PasswordHasher().hash(password))
del password
class TestUsers:
    async def get_by_username(self, name):
        return account if name == account.username else None
app.state.user_store=TestUsers()
attempts=deque()
class Login(BaseModel):
    username:str=Field(max_length=64)
    password:str=Field(max_length=256)

@app.middleware("http")
async def limits(req:Request, next_call):
    if req.method=="POST":
        cap=4194304 if "/chunks/" in req.url.path else 4096
        length=req.headers.get("content-length","")
        if not length.isdigit() or int(length)>cap:
            return Response(status_code=413)
    resp=await next_call(req)
    resp.headers["Cache-Control"]="no-store"
    resp.headers["X-Content-Type-Options"]="nosniff"
    resp.headers["Content-Security-Policy"]="default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'"
    return resp

@app.get("/health")
def health():
    return {"ok":True}

@app.post("/api/v1/login")
async def login(body:Login, request:Request,response:Response):
    verify_browser_origin(request)
    now=time.monotonic()
    while attempts and attempts[0]<now-60:
        attempts.popleft()
    if len(attempts)>=6:
        raise HTTPException(429)
    attempts.append(now)
    if not password_is_valid(account.password_hash,body.password) or body.username!=account.username:
        raise HTTPException(401)
    attempts.clear()
    response.set_cookie(SESSION_COOKIE_NAME,app.state.session_manager.issue(account.username),secure=True,httponly=True,samesite="strict",max_age=3600)
    return {"ok":True}

@app.get("/api/v1/session")
async def session(user=Depends(require_dashboard_session)):
    return {"username":user.username}

@app.post("/api/v1/logout")
async def logout(response:Response,user=Depends(require_dashboard_session)):
    response.delete_cookie(SESSION_COOKIE_NAME,secure=True,httponly=True,samesite="strict")
    return {"ok":True}

app.include_router(router,prefix="/api/v1/management-data")
app.mount("/",StaticFiles(directory="/app/frontend/dist",html=True))
