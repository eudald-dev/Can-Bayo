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

from sqlalchemy.orm import Session

from . import backup
from . import enablebanking as eb
from .config import get_settings
from .database import SessionLocal

settings = get_settings()
log = logging.getLogger("gastos.sync")
_last_sync = 0.0


def sync_all(session: Session) -> dict:
    total_new = 0
    errors = []
    # Solo las cuentas que vienen de Enable Banking (no CSV, demo ni GoCardless).
    for acc in eb.enable_banking_accounts(session):
        try:
            total_new += eb.sync_account(session, acc)
        except eb.EnableBankingError as e:
            errors.append({"account": acc.id, "error": str(e)})
    return {"nuevos": total_new, "errores": errors}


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
