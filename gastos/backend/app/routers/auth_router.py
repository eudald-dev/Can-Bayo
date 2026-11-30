from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from .. import auth
from ..config import get_settings

router = APIRouter(prefix="/api/auth", tags=["auth"])
settings = get_settings()


class LoginIn(BaseModel):
    password: str


class TokenOut(BaseModel):
    token: str


@router.get("/status")
def status():
    return {"auth_required": settings.auth_required}


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn):
    if not auth.verify_password(body.password):
        raise HTTPException(status_code=401, detail="Contraseña incorrecta")
    return {"token": auth.create_token()}


@router.get("/me")
def me(_: str = Depends(auth.require_auth)):
    return {"ok": True}
