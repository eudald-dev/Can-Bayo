"""Autenticación sencilla de un solo usuario (el dueño de la app).

- Si no hay APP_PASSWORD definida, la app es abierta (útil en local).
- Si la hay, se exige un token JWT en la cabecera Authorization: Bearer <token>.
  El token se obtiene en POST /api/auth/login con la contraseña.
"""

from __future__ import annotations

import secrets
import time

import jwt
from fastapi import Header, HTTPException

from .config import get_settings

settings = get_settings()

# Si no se define JWT_SECRET, se usa uno aleatorio por proceso (al reiniciar el
# backend habrá que volver a iniciar sesión; para persistirlo, define JWT_SECRET).
_SECRET = settings.jwt_secret or secrets.token_hex(32)
_ALG = "HS256"


def verify_password(password: str) -> bool:
    if not settings.app_password:
        return True
    return secrets.compare_digest(password, settings.app_password)


def create_token() -> str:
    now = int(time.time())
    payload = {"sub": "owner", "iat": now, "exp": now + settings.token_days * 86400}
    return jwt.encode(payload, _SECRET, algorithm=_ALG)


def _decode(token: str) -> dict:
    return jwt.decode(token, _SECRET, algorithms=[_ALG])


def require_auth(authorization: str | None = Header(default=None)) -> str:
    """Dependencia para proteger rutas. Si la auth está desactivada, pasa siempre."""
    if not settings.auth_required:
        return "owner"
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="No autenticado")
    token = authorization.split(" ", 1)[1]
    try:
        _decode(token)
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Sesión caducada")
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Token inválido")
    return "owner"
