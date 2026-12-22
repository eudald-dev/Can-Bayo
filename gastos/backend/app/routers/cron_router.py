"""Tareas programadas de Vercel (Cron Jobs), mañana y tarde: sincronizan el banco, revisan los
límites y los avisos (RN-013) y, de paso, tocan la base de datos (Supabase pausa los proyectos
gratuitos tras una semana sin actividad).

Vercel llama a GET /api/cron/sync y /api/cron/tarde con `Authorization: Bearer <CRON_SECRET>` si
esa variable de entorno existe. Sin CRON_SECRET los endpoints no existen (404): nunca quedan abiertos.
"""

from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from .. import avisos, budgets
from ..config import get_settings
from ..deps import get_db
from ..sync import sync_all

router = APIRouter(prefix="/api/cron", tags=["cron"])
settings = get_settings()


def _check(authorization: str | None) -> None:
    if not settings.cron_secret:
        raise HTTPException(status_code=404, detail="No encontrado")
    expected = f"Bearer {settings.cron_secret}"
    if not authorization or not secrets.compare_digest(authorization.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="No autorizado")


def _run(session: Session, tarde: bool) -> dict:
    session.execute(text("select 1"))  # actividad en la base de datos
    result: dict = {"banco": "sin configurar"}
    if settings.enable_configured:
        # Los bancos limitan las consultas sin el usuario delante: se salta lo sincronizado hace poco.
        result = {"banco": sync_all(session, min_minutes=60)}
    budgets.check_in_background()
    return {"ok": True, **result, "avisos": avisos.run(session, tarde=tarde)}


@router.get("/sync")
def cron_sync(authorization: str | None = Header(default=None), session: Session = Depends(get_db)):
    """Cron de la mañana (05:00 UTC): banco, límites y avisos de lo nuevo, dinero bajo y permisos."""
    _check(authorization)
    return _run(session, tarde=False)


@router.get("/tarde")
def cron_tarde(authorization: str | None = Header(default=None), session: Session = Depends(get_db)):
    """Cron de la tarde (17:00 UTC, API-020): lo mismo y, los domingos, el resumen semanal."""
    _check(authorization)
    return _run(session, tarde=True)
