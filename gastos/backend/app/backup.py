"""Copias de seguridad de la base de datos SQLite.

Uso manual:  python -m app.backup
El backend también hace una copia al día automáticamente (ver app/sync.py).
Con Postgres/Supabase no hace nada: las copias las gestiona Supabase.
"""

from __future__ import annotations

import sqlite3
import time
from datetime import datetime
from pathlib import Path

from .config import get_settings

settings = get_settings()


def sqlite_path() -> Path | None:
    url = settings.database_url
    if not url.startswith("sqlite:///"):
        return None
    return Path(url.removeprefix("sqlite:///"))


def last_backup_age_hours() -> float | None:
    files = sorted(Path(settings.backup_dir).glob("gastos-*.db"))
    if not files:
        return None
    return (time.time() - files[-1].stat().st_mtime) / 3600


def backup(force: bool = True) -> Path | None:
    """Copia consistente aunque el backend esté en marcha (API de backup de SQLite)."""
    src_path = sqlite_path()
    if src_path is None or not src_path.exists():
        return None
    if not force:
        age = last_backup_age_hours()
        if age is not None and age < 24:
            return None
    out_dir = Path(settings.backup_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    out = out_dir / f"gastos-{datetime.now():%Y%m%d-%H%M%S}.db"
    src = sqlite3.connect(src_path)
    dst = sqlite3.connect(out)
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()
    # Conservar solo las últimas N copias
    files = sorted(out_dir.glob("gastos-*.db"))
    for old in files[: max(0, len(files) - settings.backup_keep)]:
        old.unlink(missing_ok=True)
    return out


if __name__ == "__main__":
    path = backup(force=True)
    print(f"Copia guardada en {path}" if path else "No hay base de datos SQLite que copiar.")
