from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from .. import auth
from ..config import get_settings
from ..deps import get_db

router = APIRouter(prefix="/api/auth", tags=["auth"])
settings = get_settings()


class LoginIn(BaseModel):
    password: str = Field(max_length=500)


class TokenOut(BaseModel):
    token: str


@router.get("/status")
def status():
    # En Vercel sin contraseña configurada la app no sirve datos: se pide la configuración.
    return {"auth_required": settings.auth_required or settings.serverless}


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, request: Request, session: Session = Depends(get_db)):
    if settings.serverless and not settings.auth_required:
        raise HTTPException(status_code=503, detail="Falta APP_PASSWORD en la configuración del servidor.")
    ip = auth.client_ip(request.headers.get("x-forwarded-for"), request.client.host if request.client else None)
    auth.check_login_allowed(session, ip)
    if not auth.verify_password(body.password):
        auth.record_failure(session, ip)
        raise HTTPException(status_code=401, detail="Contraseña incorrecta")
    return {"token": auth.create_token()}


@router.get("/me")
def me(_: str = Depends(auth.require_auth)):
    return {"ok": True}
