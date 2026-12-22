"""Mi dinero (RF-027, RN-011): cuánto dinero hay en total, de dónde sale y hacia dónde va.

- Cuenta conectada (Enable Banking): el saldo que dio el banco en la última sincronización
  (`accounts.balance`, con su hora en `balance_at`).
- Cuenta sin conexión (CSV): el saldo de referencia que escribe el usuario, con su día, más los
  movimientos con fecha posterior (los de ese día o antes se consideran ya incluidos).
- Total: suma en euros (RN-010) de las cuentas incluidas. Los traspasos entre cuentas propias
  se compensan solos (salen de una y entran en otra).
- Evolución: se reconstruye hacia atrás desde el total actual restando los movimientos.
- Previsión a fin de mes: lo que un mes normal aún gasta a partir de hoy y la nómina esperada.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from statistics import median

from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from . import database as db
from . import fx, stats

NOMINA_MIN = 300.0  # ingreso mínimo para considerarlo nómina


def _connected(acc: db.Account) -> bool:
    req = acc.requisition
    return bool(req and (req.reference or "").startswith("eb:"))


def default_name(acc: db.Account) -> str:
    bank = (acc.institution_name or acc.name or "Cuenta").replace("Banco de ", "").replace("Banco ", "")
    return bank if fx.is_eur(acc.currency) else f"{bank} · {acc.currency}"


def _iso(value) -> str | None:
    if value is None:
        return None
    if isinstance(value, datetime) and value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


def account_view(session: Session, acc: db.Account, today: date) -> dict:
    """Saldo de una cuenta según RN-011, en su moneda y en euros."""
    T = db.Transaction
    last_move = session.query(func.max(T.booking_date)).filter(T.account_id == acc.id).scalar()
    connected = _connected(acc)
    bank_time = acc.balance_at or (acc.last_synced_at if connected else None)
    if connected and bank_time is not None:
        fuente, saldo_moneda, fecha = "banco", float(acc.balance or 0.0), _iso(bank_time)
    elif acc.manual_balance is not None:
        since = acc.manual_balance_at or today
        later = session.query(func.coalesce(func.sum(T.amount), 0.0)).filter(
            T.account_id == acc.id, T.booking_date > since).scalar()
        fuente, saldo_moneda, fecha = "manual", round(acc.manual_balance + float(later or 0.0), 2), since.isoformat()
    else:
        fuente, saldo_moneda, fecha = "sin_saldo", None, None
    saldo = fx.to_eur(session, saldo_moneda, acc.currency, today) if saldo_moneda is not None else None
    return {
        "id": acc.id,
        "nombre": acc.alias or default_name(acc),
        "alias": acc.alias or "",
        "banco": acc.institution_name or "",
        "moneda": (acc.currency or "EUR").upper(),
        "saldo": saldo,
        "saldo_moneda": saldo_moneda,
        "fuente": fuente,
        "fecha": fecha,
        "incluida": bool(acc.include_in_total if acc.include_in_total is not None else True),
        "conectada": connected,
        "ultimo_movimiento": last_move.isoformat() if last_move else None,
        "saldo_referencia": acc.manual_balance,
        "fecha_referencia": acc.manual_balance_at.isoformat() if acc.manual_balance_at else None,
    }


def history(session: Session, total: float, account_ids: list[str], today: date, days: int = 365) -> list[dict]:
    """Dinero total al final de cada día: el de hoy menos lo que se movió después (RN-011)."""
    if not account_ids:
        return []
    T = db.Transaction
    start = today - timedelta(days=days)
    per_day: dict[date, float] = defaultdict(float)
    rows = (
        session.query(T.booking_date, T.amount, T.amount_eur, T.currency)
        .filter(T.account_id.in_(account_ids), T.booking_date > start, T.booking_date <= today)
        .all()
    )
    for d, amount, amount_eur, currency in rows:
        v = amount_eur if amount_eur is not None else (amount if fx.is_eur(currency) else None)
        if v is not None and d is not None:
            per_day[d] += v
    out = []
    running = total
    for i in range(days + 1):
        d = today - timedelta(days=i)
        out.append({"dia": d.isoformat(), "total": round(running, 2)})
        running -= per_day.get(d, 0.0)
    out.reverse()
    return out


def expected_income(session: Session, today: date, months: int = 3) -> dict | None:
    """Nómina habitual (el ingreso mayor de cada uno de los últimos meses completos): día e
    importe medianos, y si ya ha llegado este mes."""
    first = today.replace(day=1)
    since = stats.add_months(first, -months)
    txns = (
        session.query(db.Transaction)
        .options(joinedload(db.Transaction.category))
        .join(db.Category, db.Transaction.category_id == db.Category.id)
        .filter(db.Category.kind == "ingreso", db.Transaction.booking_date >= since)
        .all()
    )
    best: dict[str, tuple[float, int]] = {}
    this_month = 0.0
    for t in txns:
        v = fx.eur_of(t)
        if v is None or v < NOMINA_MIN or not t.booking_date:
            continue
        if t.booking_date >= first:
            this_month = max(this_month, v)
            continue
        k = stats.month_key(t.booking_date)
        if k not in best or v > best[k][0]:
            best[k] = (v, t.booking_date.day)
    if not best:
        return None
    importe = round(median(v for v, _ in best.values()), 2)
    return {"importe": importe, "dia": int(median(d for _, d in best.values())),
            "recibida": this_month >= 0.6 * importe}


def forecast(session: Session, total: float, today: date) -> dict:
    mes = stats.month_key(today)
    normal, _ = stats.normal_cumulative(session, mes)
    i = today.day - 1
    gasto_restante = round(max(0.0, normal[-1] - normal[min(i, len(normal) - 1)]), 2) if normal else 0.0
    nomina = expected_income(session, today)
    esperado = nomina["importe"] if nomina and not nomina["recibida"] else 0.0
    fin_mes = round(total - gasto_restante, 2)
    return {"fin_mes": fin_mes, "gasto_restante": gasto_restante, "ingresos_esperados": esperado,
            "con_nomina": round(fin_mes + esperado, 2), "dia_nomina": nomina["dia"] if nomina else None,
            "nomina_recibida": bool(nomina and nomina["recibida"])}


def totals(session: Session, today: date | None = None) -> tuple[float, list[dict]]:
    """Dinero total (RN-011) y las cuentas que suman, sin la evolución ni la previsión."""
    today = today or date.today()
    views = _views(session, today)
    included = [v for v in views if v["incluida"] and v["saldo"] is not None]
    return round(sum(v["saldo"] for v in included), 2), included


def _views(session: Session, today: date) -> list[dict]:
    accounts = session.query(db.Account).options(joinedload(db.Account.requisition)).all()
    # Cambio del día para los saldos en otra moneda (como mucho una descarga al día por moneda).
    needed = {(a.currency or "EUR").upper(): {today} for a in accounts
              if not fx.is_eur(a.currency) and (a.balance or a.manual_balance)}
    if needed:
        try:
            fx.ensure_rates(session, needed, today=today)
        except Exception:
            session.rollback()
    views = [account_view(session, a, today) for a in accounts]
    views.sort(key=lambda v: (not v["incluida"], v["saldo"] is None, -(v["saldo"] or 0)))
    return views


def summary(session: Session, today: date | None = None) -> dict:
    today = today or date.today()
    views = _views(session, today)
    included = [v for v in views if v["incluida"] and v["saldo"] is not None]
    total = round(sum(v["saldo"] for v in included), 2)
    fechas = [v["fecha"] for v in included if v["fuente"] == "banco" and v["fecha"]]
    ids = [v["id"] for v in included]
    sin_cambio = 0
    if ids:
        T = db.Transaction
        sin_cambio = session.query(func.count(T.id)).filter(
            T.account_id.in_(ids), T.amount_eur.is_(None), T.currency.isnot(None), T.currency != "",
            T.currency != "EUR").scalar() or 0
    return {
        "total": total,
        "actualizado": min(fechas) if fechas else None,
        "cuentas": views,
        "historia": history(session, total, ids, today),
        "prevision": forecast(session, total, today),
        "sin_cambio": int(sin_cambio),
    }
