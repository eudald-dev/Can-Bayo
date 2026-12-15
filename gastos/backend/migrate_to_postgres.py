"""Copia tu base de datos local (SQLite) a Supabase (Postgres).

    cd gastos/backend
    .venv/Scripts/python.exe migrate_to_postgres.py            # copia (se niega si el destino ya tiene datos)
    .venv/Scripts/python.exe migrate_to_postgres.py --reemplazar  # vacía el destino y vuelve a copiar
    .venv/Scripts/python.exe migrate_to_postgres.py --descargar   # copia de seguridad de Supabase en backups/

La dirección de Supabase se lee de SUPABASE_DATABASE_URL en el .env (no se pasa por la línea de
comandos ni se imprime nunca). Usa la cadena «Session pooler» o «Direct connection» de
Supabase → Connect (el modo transacción también vale, pero para copiar en bloque va mejor la
de sesión).

Qué NO se copia, a propósito:
  · auth_states, login_attempts, budget_alerts → son temporales (se regeneran solos).
  · push_subscriptions y la clave VAPID → los avisos de tu ordenador no sirven en la web publicada;
    allí te vuelves a suscribir y se crea una clave nueva.
  · Casa (provider_connections, devices, device_commands, scenes) → las credenciales van cifradas con
    una clave local; en la web publicada se vuelven a conectar los proveedores.

El resultado son solo recuentos y totales: ninguna descripción ni importe suelto sale por pantalla.
"""

from __future__ import annotations

import argparse
import os
import sys
from datetime import datetime
from pathlib import Path

from dotenv import dotenv_values
from sqlalchemy import func, select, text
from sqlalchemy.engine import Engine

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app import database as db  # noqa: E402

SKIP_TABLES = {"auth_states", "login_attempts", "budget_alerts", "push_subscriptions",
               # Casa: las credenciales van cifradas con una clave local que no vale en la web
               # publicada; allí se vuelven a conectar los proveedores (y se descubren los aparatos).
               "provider_connections", "devices", "device_commands", "scenes"}
SKIP_SETTINGS = {"vapid_private_pem"}
CHUNK = 500


def _tables():
    return [t for t in db.Base.metadata.sorted_tables if t.name not in SKIP_TABLES]


def counts(engine: Engine) -> dict[str, int]:
    out = {}
    with engine.connect() as c:
        for t in _tables():
            out[t.name] = c.execute(select(func.count()).select_from(t)).scalar_one()
    return out


def total_amount(engine: Engine) -> float:
    t = db.Transaction.__table__
    with engine.connect() as c:
        return round(c.execute(select(func.coalesce(func.sum(t.c.amount), 0))).scalar_one(), 2)


def copy_all(src: Engine, dst: Engine, replace: bool = False) -> dict[str, int]:
    """Copia tabla a tabla (en orden de dependencias) conservando los ids. Devuelve lo copiado."""
    db.Base.metadata.create_all(dst)
    existing = counts(dst)
    if any(existing.get(t, 0) for t in ("transactions", "accounts")):
        if not replace:
            raise SystemExit("El destino ya tiene datos. Usa --reemplazar si quieres vaciarlo y copiar de nuevo.")
        with dst.begin() as c:
            for t in reversed(_tables()):
                c.execute(t.delete())
    copied: dict[str, int] = {}
    for t in _tables():
        with src.connect() as sc:
            rows = [dict(r._mapping) for r in sc.execute(select(t))]
        if t.name == "settings":
            rows = [r for r in rows if r["key"] not in SKIP_SETTINGS]
        with dst.begin() as dc:
            for i in range(0, len(rows), CHUNK):
                dc.execute(t.insert(), rows[i:i + CHUNK])
        copied[t.name] = len(rows)
    if dst.dialect.name == "postgresql":
        reset_sequences(dst)
    return copied


def reset_sequences(dst: Engine) -> None:
    """Tras insertar ids a mano, la siguiente fila nueva debe seguir desde el máximo."""
    with dst.begin() as c:
        for t in _tables():
            pk = list(t.primary_key.columns)
            if len(pk) == 1 and pk[0].autoincrement is not False and str(pk[0].type) == "INTEGER":
                c.execute(text(
                    f"select setval(pg_get_serial_sequence('{t.name}', '{pk[0].name}'), "
                    f"coalesce(max({pk[0].name}), 1), max({pk[0].name}) is not null) from {t.name}"))


def _report(copied: dict[str, int], src: Engine, dst: Engine) -> None:
    after = counts(dst)
    ok = True
    for name, n in copied.items():
        flag = "OK" if after[name] == n else "¡NO COINCIDE!"
        ok &= after[name] == n
        print(f"  {name:16s} {n:6d} copiados · en destino {after[name]:6d}  {flag}")
    a, b = total_amount(src), total_amount(dst)
    same = abs(a - b) < 0.01
    ok &= same
    print(f"  suma de importes: origen {a:.2f} · destino {b:.2f}  {'OK' if same else '¡NO COINCIDE!'}")
    if not ok:
        raise SystemExit("La copia no coincide: revisa lo de arriba antes de usarla.")


def main() -> None:
    ap = argparse.ArgumentParser(description="Copia gastos.db a Supabase (o una copia de Supabase a tu ordenador)")
    ap.add_argument("--reemplazar", action="store_true", help="vacía el destino antes de copiar")
    ap.add_argument("--origen", default="sqlite:///./gastos.db", help="base de datos local de origen")
    ap.add_argument("--descargar", action="store_true",
                    help="al revés: guarda una copia de Supabase en backups/supabase-<fecha>.db")
    args = ap.parse_args()

    url = (os.environ.get("SUPABASE_DATABASE_URL") or dotenv_values(".env").get("SUPABASE_DATABASE_URL") or "").strip()
    if not url:
        raise SystemExit("Falta SUPABASE_DATABASE_URL en gastos/backend/.env (la cadena de conexión de Supabase).")
    for prefix in ("postgresql://", "postgres://"):
        if url.startswith(prefix):
            url = "postgresql+psycopg://" + url[len(prefix):]
    remote = db.make_engine(url)

    if args.descargar:
        out = Path("backups") / f"supabase-{datetime.now():%Y%m%d-%H%M}.db"
        out.parent.mkdir(exist_ok=True)
        local = db.make_engine(f"sqlite:///{out.as_posix()}")
        print("Descargando una copia de Supabase… (solo se muestran recuentos)")
        _report(copy_all(remote, local), remote, local)
        print(f"Listo: {out}")
        return

    if not args.origen.startswith("sqlite:///") or not Path(args.origen.removeprefix("sqlite:///")).is_file():
        raise SystemExit(f"No encuentro la base de datos de origen ({args.origen}).")
    local = db.make_engine(args.origen)
    print("Copiando a Supabase… (solo se muestran recuentos)")
    _report(copy_all(local, remote, replace=args.reemplazar), local, remote)
    print("Listo. Tu base de datos ya está en Supabase.")


if __name__ == "__main__":
    main()
