"""Tarea programada de Vercel (Cron Jobs): sincroniza el banco, revisa los límites y, de paso,
toca la base de datos (Supabase pausa los proyectos gratuitos tras una semana sin actividad).

Vercel llama a GET /api/cron/sync con `Authorization: Bearer <CRON_SECRET>` si esa variable de
entorno existe. Sin CRON_SECRET el endpoint no existe (404): nunca queda abierto.
"""

from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session

from .. import budgets
from ..config import get_settings
from ..deps import get_db
from ..sync import sync_all

router = APIRouter(prefix="/api/cron", tags=["cron"])
settings = get_settings()


@router.get("/sync")
def cron_sync(authorization: str | None = Header(default=None), session: Session = Depends(get_db)):
    if not settings.cron_secret:
        raise HTTPException(status_code=404, detail="No encontrado")
    expected = f"Bearer {settings.cron_secret}"
    if not authorization or not secrets.compare_digest(authorization.encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="No autorizado")
    session.execute(text("select 1"))  # actividad en la base de datos
    result: dict = {"banco": "sin configurar"}
    if settings.enable_configured:
        # Los bancos limitan las consultas sin el usuario delante: se salta lo sincronizado hace poco.
        result = {"banco": sync_all(session, min_minutes=60)}
    budgets.check_in_background()
    return {"ok": True, **result}
