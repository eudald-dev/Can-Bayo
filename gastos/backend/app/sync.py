"""Sincronización con el banco y tareas automáticas.

- sync_all(): trae movimientos nuevos de todas las cuentas de Enable Banking.
- background_loop(): dentro del backend, sincroniza cada AUTO_SYNC_HOURS horas y
  hace una copia de seguridad al día. No hace falta cron ni tener la app abierta.
- Uso manual (también con contraseña puesta, porque no pasa por la API):
      python -m app.sync
"""

from __future__ import annotations

import asyncio
import logging
import time
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from . import backup, budgets, fx
from . import enablebanking as eb
from .config import get_settings
from . import database as db
from .database import SessionLocal

settings = get_settings()
log = logging.getLogger("gastos.sync")
_last_sync = 0.0


def sync_all(session: Session, min_minutes: float = 0) -> dict:
    """Trae lo nuevo de cada cuenta. Con min_minutes, se salta las que se sincronizaron hace
    menos de ese tiempo (los bancos limitan las consultas a unas 4 al día)."""
    total_new = 0
    errors = []
    skipped = 0
    now = datetime.now(timezone.utc)
    recovered = recover_accounts(session, errors, now)
    # Solo las cuentas que vienen de Enable Banking (no CSV, demo ni GoCardless).
    for acc in eb.enable_banking_accounts(session):
        last = acc.last_synced_at
        if last is not None and last.tzinfo is None:
            last = last.replace(tzinfo=timezone.utc)
        if min_minutes and last and now - last < timedelta(minutes=min_minutes):
            skipped += 1
            continue
        try:
            total_new += eb.sync_account(session, acc)
        except eb.EnableBankingError as e:
            session.rollback()
            errors.append({"account": acc.id, "error": str(e)})
    try:
        fx.fill_amount_eur(session)  # movimientos en otra moneda → euros (RN-010)
    except Exception as e:  # el cambio de moneda nunca debe tumbar la sincronización
        session.rollback()
        log.warning("No se pudieron pasar a euros: %s", e)
    if total_new:
        budgets.check_in_background()  # avisa si lo nuevo te pasa de algún límite
    return {"nuevos": total_new, "errores": errors, "omitidas": skipped, "recuperadas": recovered}


def recover_accounts(session: Session, errors: list, now: datetime | None = None) -> int:
    """Antes de sincronizar, da de alta las cuentas de las sesiones vigentes que falten (RN-012).
    Un fallo aquí no impide sincronizar el resto."""
    now = now or datetime.now(timezone.utc)
    recovered = 0
    if not settings.enable_configured:
        return 0
    reqs = session.query(db.Requisition).filter(db.Requisition.reference.like(f"{eb.EB_REF_PREFIX}%")).all()
    for req in reqs:
        expires = req.expires_at
        if expires is not None and expires.tzinfo is None:
            expires = expires.replace(tzinfo=timezone.utc)
        if expires is not None and expires < now:
            continue
        try:
            recovered += len(eb.recover_session_accounts(session, req))
        except eb.EnableBankingError as e:
            session.rollback()
            errors.append({"account": f"sesión {req.id[:8]}", "error": str(e)})
    return recovered


def run_due_tasks(now: float | None = None) -> dict:
    """Ejecuta lo que toque: copia diaria y sincronización periódica."""
    global _last_sync
    now = now or time.time()
    done: dict = {}
    try:
        path = backup.backup(force=False)
        if path:
            done["copia"] = str(path)
    except Exception as e:  # una copia fallida no debe tumbar el backend
        log.warning("Copia de seguridad fallida: %s", e)
    hours = settings.auto_sync_hours
    if settings.enable_configured and hours > 0 and now - _last_sync >= hours * 3600:
        _last_sync = now
        with SessionLocal() as session:
            done["sync"] = sync_all(session)
        log.info("Sincronización automática: %s", done["sync"])
    return done


async def background_loop(tick_seconds: int = 3600, first_delay: int = 30) -> None:
    await asyncio.sleep(first_delay)  # deja que el backend arranque del todo
    while True:
        try:
            await asyncio.to_thread(run_due_tasks)
        except Exception as e:
            log.warning("Tarea automática fallida: %s", e)
        await asyncio.sleep(tick_seconds)


if __name__ == "__main__":
    from .database import init_db

    init_db()
    with SessionLocal() as s:
        r = sync_all(s)
    print(f"{r['nuevos']} movimiento(s) nuevo(s).")
    for err in r["errores"]:
        print(f"  Error en {err['account']}: {err['error']}")
