"""Todo en euros (RN-010): cambios de referencia del BCE y `transactions.amount_eur`.

Un movimiento en otra moneda (p. ej. el bolsillo de florines de Revolut) se pasa a euros con
el cambio que publica el BCE para su fecha o, si ese día no hubo (fin de semana, festivo), el
último anterior. Sin cambio disponible, el movimiento no entra en las sumas («sin cambio»).

Del BCE solo se descargan sus ficheros públicos: no se envía ningún dato del usuario. Se
pregunta como mucho una vez al día por moneda, y nunca al arrancar (para no frenar el arranque
en Vercel): los importes en euros se rellenan al sincronizar.
"""

from __future__ import annotations

import csv
import io
import logging
import os
import xml.etree.ElementTree as ET
import zipfile
from datetime import date, timedelta

import httpx
from sqlalchemy import or_, update
from sqlalchemy.orm import Session

from . import database as db

log = logging.getLogger("gastos.fx")

ECB_90D = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml"
ECB_HIST = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.zip"
MAX_GAP_DAYS = 10  # un cambio de más de 10 días antes ya no vale para esa fecha
ATTEMPT_KEY = "fx_intento:{}"


def is_eur(currency: str | None) -> bool:
    return (currency or "EUR").upper() == "EUR"


def eur_of(t) -> float | None:
    """Importe en euros de un movimiento, o None si está en otra moneda y no hay cambio."""
    amount_eur = getattr(t, "amount_eur", None)
    if amount_eur is not None:
        return amount_eur
    return t.amount if is_eur(getattr(t, "currency", "EUR")) else None


# ---------------------------------------------------------------------------
# Descarga y lectura de los cambios del BCE
# ---------------------------------------------------------------------------
def parse_ecb_xml(text: str) -> dict[str, dict[date, float]]:
    """{moneda: {día: unidades por 1 €}} a partir del XML diario o de 90 días del BCE."""
    out: dict[str, dict[date, float]] = {}
    root = ET.fromstring(text)
    for cube in root.iter():
        day = cube.attrib.get("time")
        if not day:
            continue
        d = date.fromisoformat(day)
        for c in cube:
            cur, rate = c.attrib.get("currency"), c.attrib.get("rate")
            if cur and rate:
                out.setdefault(cur.upper(), {})[d] = float(rate)
    return out


def parse_ecb_csv(text: str) -> dict[str, dict[date, float]]:
    """Lo mismo con el CSV del histórico completo (cabecera Date,USD,JPY,…; «N/A» sin dato)."""
    out: dict[str, dict[date, float]] = {}
    rows = csv.reader(io.StringIO(text))
    header = [h.strip().upper() for h in next(rows)]
    for row in rows:
        if not row or not row[0].strip():
            continue
        d = date.fromisoformat(row[0].strip())
        for cur, value in zip(header[1:], row[1:]):
            value = value.strip()
            if cur and value and value.upper() != "N/A":
                out.setdefault(cur, {})[d] = float(value)
    return out


def fetch_ecb(full: bool) -> dict[str, dict[date, float]]:
    """Descarga los cambios públicos del BCE (últimos 90 días o el histórico completo)."""
    if os.environ.get("FX_OFFLINE") == "1":  # los tests nunca salen a la red
        raise RuntimeError("Cambios del BCE desactivados (FX_OFFLINE=1)")
    if full:
        r = httpx.get(ECB_HIST, timeout=30, follow_redirects=True)
        r.raise_for_status()
        with zipfile.ZipFile(io.BytesIO(r.content)) as z:
            name = next(n for n in z.namelist() if n.lower().endswith(".csv"))
            return parse_ecb_csv(z.read(name).decode("utf-8"))
    r = httpx.get(ECB_90D, timeout=20, follow_redirects=True)
    r.raise_for_status()
    return parse_ecb_xml(r.text)


def store_rates(session: Session, currency: str, rates: dict[date, float]) -> int:
    known = {d for (d,) in session.query(db.FxRate.day).filter(db.FxRate.currency == currency)}
    n = 0
    for d, rate in rates.items():
        if d not in known:
            session.add(db.FxRate(currency=currency, day=d, rate=rate))
            n += 1
    session.commit()
    return n


def rate_on(session: Session, currency: str, day: date) -> float | None:
    """Unidades de `currency` por 1 € el día `day` (o el último publicado antes, hasta 10 días)."""
    if is_eur(currency):
        return 1.0
    row = (
        session.query(db.FxRate)
        .filter(db.FxRate.currency == currency.upper(), db.FxRate.day <= day,
                db.FxRate.day >= day - timedelta(days=MAX_GAP_DAYS))
        .order_by(db.FxRate.day.desc())
        .first()
    )
    return row.rate if row else None


def ensure_rates(session: Session, needed: dict[str, set[date]], today: date | None = None,
                 fetch=fetch_ecb) -> None:
    """Descarga lo que falte para cubrir esas fechas, como mucho una vez al día por moneda.
    Un fallo de red no rompe nada: los movimientos quedan «sin cambio» hasta la próxima vez."""
    today = today or date.today()
    for currency, days in needed.items():
        currency = currency.upper()
        if is_eur(currency) or not days:
            continue
        missing = {d for d in days if rate_on(session, currency, d) is None}
        if not missing:
            continue
        attempt = session.get(db.Setting, ATTEMPT_KEY.format(currency))
        if attempt and attempt.value == today.isoformat():
            continue
        if attempt is None:
            attempt = db.Setting(key=ATTEMPT_KEY.format(currency), value="")
            session.add(attempt)
        attempt.value = today.isoformat()
        session.commit()
        try:
            data = fetch(full=min(missing) < today - timedelta(days=85))
        except Exception as e:  # red caída, BCE lento… se reintentará otro día
            log.warning("No se pudieron descargar los cambios del BCE: %s", e)
            continue
        store_rates(session, currency, data.get(currency, {}))


def to_eur(session: Session, amount: float, currency: str | None, day: date | None = None) -> float | None:
    """Importe en euros (para saldos): None si no hay cambio disponible."""
    if is_eur(currency) or amount == 0:
        return amount
    rate = rate_on(session, currency or "", day or date.today())
    return round(amount / rate, 2) if rate else None


def fill_amount_eur(session: Session, fetch: bool = True, today: date | None = None, fetcher=fetch_ecb) -> dict:
    """Rellena `amount_eur` donde falta. Los de euros, de una vez y sin red; los de otra
    moneda, con el cambio de su fecha (descargándolo del BCE si `fetch`)."""
    T = db.Transaction
    res = session.execute(
        update(T)
        .where(T.amount_eur.is_(None), or_(T.currency.is_(None), T.currency == "", T.currency == "EUR"))
        .values(amount_eur=T.amount)
    )
    session.commit()
    filled = res.rowcount or 0
    foreign = session.query(T).filter(T.amount_eur.is_(None)).all()
    foreign = [t for t in foreign if not is_eur(t.currency)]
    if foreign and fetch:
        needed: dict[str, set[date]] = {}
        for t in foreign:
            if t.booking_date:
                needed.setdefault(t.currency.upper(), set()).add(t.booking_date)
        ensure_rates(session, needed, today=today, fetch=fetcher)
    sin_cambio = 0
    for t in foreign:
        rate = rate_on(session, t.currency, t.booking_date) if t.booking_date else None
        if rate:
            t.amount_eur = round(t.amount / rate, 2)
            filled += 1
        else:
            sin_cambio += 1
    session.commit()
    return {"rellenados": filled, "sin_cambio": sin_cambio}
