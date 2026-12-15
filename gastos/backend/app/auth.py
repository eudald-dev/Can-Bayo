"""Autenticación sencilla de un solo usuario (el dueño de la app).

- Si no hay APP_PASSWORD definida, la app es abierta (útil en local)… salvo en Vercel, donde
  se niega a servir nada: una app de finanzas pública sin contraseña no es una opción.
- Si la hay, se exige un token JWT en la cabecera Authorization: Bearer <token>.
  El token se obtiene en POST /api/auth/login con la contraseña.
- Los intentos fallidos se cuentan por IP en la base de datos (ver `check_login_allowed`).
"""

from __future__ import annotations

import hashlib
import secrets
import time
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Header, HTTPException
from sqlalchemy.orm import Session

from . import database as db
from .config import get_settings

settings = get_settings()

_ALG = "HS256"
MAX_FAILS = 8  # intentos fallidos por IP…
WINDOW_MIN = 15  # …en esta ventana, y luego se bloquea hasta que pase


def _secret() -> str:
    """Secreto para firmar la sesión. Debe ser el MISMO en todas las instancias: JWT_SECRET, o
    uno derivado de la contraseña si no se define (así las sesiones sobreviven a reinicios y
    cambiar la contraseña las cierra todas)."""
    if settings.jwt_secret:
        return settings.jwt_secret
    return hashlib.sha256(("gastos-jwt:" + settings.app_password).encode()).hexdigest()


def verify_password(password: str) -> bool:
    if not settings.app_password:
        return True
    return secrets.compare_digest(password.encode(), settings.app_password.encode())


def create_token() -> str:
    now = int(time.time())
    payload = {"sub": "owner", "iat": now, "exp": now + settings.token_days * 86400}
    return jwt.encode(payload, _secret(), algorithm=_ALG)


def _decode(token: str) -> dict:
    return jwt.decode(token, _secret(), algorithms=[_ALG])


def require_auth(authorization: str | None = Header(default=None)) -> str:
    """Dependencia para proteger rutas. Si la auth está desactivada, pasa siempre (en local)."""
    if not settings.auth_required:
        if settings.serverless:
            raise HTTPException(
                status_code=503,
                detail="Falta APP_PASSWORD: la app publicada no se sirve sin contraseña.",
            )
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


# ---------------------------------------------------------------------------
# Freno a la fuerza bruta
# ---------------------------------------------------------------------------
def client_ip(forwarded: str | None, fallback: str | None) -> str:
    """IP del visitante. Detrás de Vercel viene en x-forwarded-for (la pone la plataforma);
    se toma la primera."""
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    return (fallback or "desconocida")[:64]


def check_login_allowed(session: Session, ip: str, now: datetime | None = None) -> None:
    """Lanza 429 si esta IP ha fallado demasiadas veces en los últimos minutos."""
    now = now or datetime.now(timezone.utc)
    since = now - timedelta(minutes=WINDOW_MIN)
    session.query(db.LoginAttempt).filter(db.LoginAttempt.at < since).delete(synchronize_session=False)
    fails = session.query(db.LoginAttempt).filter(db.LoginAttempt.ip == ip, db.LoginAttempt.at >= since).count()
    session.commit()
    if fails >= MAX_FAILS:
        raise HTTPException(
            status_code=429, detail=f"Demasiados intentos. Espera {WINDOW_MIN} minutos e inténtalo de nuevo."
        )


def record_failure(session: Session, ip: str) -> None:
    session.add(db.LoginAttempt(ip=ip))
    session.commit()
    time.sleep(0.6)  # cada fallo cuesta tiempo también a quien no se detiene
