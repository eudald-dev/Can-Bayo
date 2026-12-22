"""Límites mensuales por categoría y avisos al acercarse (80 %) o pasarse (100 %).

Un límite es una cantidad fija ("eur": 200 €/mes) o un porcentaje de tus ingresos
("pct": 10 % de lo que ingresas al mes). La base de los porcentajes es la que fijes en
Presupuestos o, si no, la media de tus ingresos de los 3 últimos meses completos.

Cada umbral avisa una sola vez por categoría y mes (tabla budget_alerts). Al cambiar un
límite, lo que ya esté superado se da por sabido: solo avisa lo que cruces a partir de ahí.
"""

from __future__ import annotations

import calendar
import logging
from datetime import date

from sqlalchemy.orm import Session

from . import database as db
from . import push, stats
from .eur import eur
from .database import SessionLocal

log = logging.getLogger("gastos.budgets")
LEVELS = (80, 100)
BASE_KEY = "presupuesto_base"


# ---------------------------------------------------------------------------
# Ajustes
# ---------------------------------------------------------------------------
def get_setting(session: Session, key: str, default: str = "") -> str:
    s = session.get(db.Setting, key)
    return s.value if s else default


def set_setting(session: Session, key: str, value: str) -> None:
    s = session.get(db.Setting, key)
    if s:
        s.value = value
    else:
        session.add(db.Setting(key=key, value=value))
    session.commit()


def income_base(session: Session, today: date | None = None) -> dict:
    """Ingresos mensuales de referencia para los límites en %."""
    today = today or date.today()
    meses = stats.last_months(4, today)[:-1]  # los 3 meses completos anteriores
    totals = []
    for mes in meses:
        desde, hasta = stats.month_bounds(mes)
        txns = stats.transactions(session, desde, hasta)
        _, ingresos = stats.split(txns)
        kinds = {c.id: c.kind for t in txns if (c := t.category)}
        total = sum(b["total"] for b in ingresos if kinds.get(b["category_id"]) == "ingreso")
        if total > 0:
            totals.append(total)
    auto = round(sum(totals) / len(totals), 2) if totals else 0.0
    try:
        fija = max(0.0, float(get_setting(session, BASE_KEY, "0") or 0))
    except ValueError:
        fija = 0.0
    return {"base": fija or auto, "base_auto": auto, "base_fija": fija, "meses_base": meses}


def limit_of(c: db.Category, base: float) -> float | None:
    if c.budget_mode == "eur" and c.budget_value > 0:
        return round(c.budget_value, 2)
    if c.budget_mode == "pct" and c.budget_value > 0 and base > 0:
        return round(base * c.budget_value / 100, 2)
    return None


# ---------------------------------------------------------------------------
# Estado del mes
# ---------------------------------------------------------------------------
def status(session: Session, mes: str | None = None, today: date | None = None) -> dict:
    today = today or date.today()
    mes = mes or stats.month_key(today)
    desde, fin = stats.month_bounds(mes)
    dias = calendar.monthrange(desde.year, desde.month)[1]
    actual = mes == stats.month_key(today)
    dia = today.day if actual else dias

    spent = stats.spent_by_category(stats.transactions(session, desde, fin))
    # Media de los 3 meses completos anteriores a este, para orientar al poner límites.
    prev = [stats.month_key(stats.add_months(desde, -i)) for i in (3, 2, 1)]
    hist: dict[int, float] = {}
    for m in prev:
        for cid, v in stats.spent_by_category(stats.transactions(session, *stats.month_bounds(m))).items():
            hist[cid] = hist.get(cid, 0.0) + v
    base = income_base(session, today)

    items = []
    for c in session.query(db.Category).filter(db.Category.kind == "gasto").all():
        limite = limit_of(c, base["base"])
        gastado = round(spent.get(c.id, 0.0), 2)
        prevision = round(gastado / dia * dias, 2) if actual and dia else gastado
        pct = round(gastado / limite, 4) if limite else None
        nivel = None
        if pct is not None:
            nivel = "pasado" if pct >= 1 else "aviso" if pct >= LEVELS[0] / 100 else "ok"
        items.append({
            "category_id": c.id, "name": c.name, "emoji": c.emoji, "color": c.color,
            "modo": c.budget_mode or "", "valor": c.budget_value or 0.0,
            "limite": limite, "gastado": gastado, "pct": pct, "prevision": prevision,
            "nivel": nivel, "media": round(hist.get(c.id, 0.0) / 3, 2),
        })
    # Primero los que tienen límite (los más apurados arriba); luego por gasto habitual.
    items.sort(key=lambda i: (i["limite"] is None, -(i["pct"] or 0), -i["media"], -i["gastado"]))
    con = [i for i in items if i["limite"]]
    return {
        "mes": mes, "dia": dia, "dias": dias, **base,
        "total_limite": round(sum(i["limite"] for i in con), 2),
        "total_gastado": round(sum(i["gastado"] for i in con), 2),
        "items": items,
    }


def _reached(item: dict) -> set[int]:
    pct = item["pct"] or 0
    return {lv for lv in LEVELS if pct * 100 >= lv}


def _message(item: dict, level: int, st: dict) -> dict:
    name = f"{item['emoji']} {item['name']}".strip()
    url = f"/categoria/{item['category_id']}"
    if level >= 100:
        over = item["gastado"] - item["limite"]
        return push.notification(
            f"Te has pasado en {name}",
            f"Llevas {eur(item['gastado'])} de {eur(item['limite'])} este mes ({eur(over, sign=True)}).",
            url, tag=f"presupuesto-{item['category_id']}",
        )
    body = f"Llevas {eur(item['gastado'])} de {eur(item['limite'])} ({round(item['pct'] * 100)} %)."
    if item["prevision"] > item["limite"] and st["dia"] < st["dias"]:
        body += f" A este ritmo acabarás el mes en {eur(item['prevision'])}."
    return push.notification(f"{name}: al {round(item['pct'] * 100)} % del límite", body, url,
                             tag=f"presupuesto-{item['category_id']}")


def check_and_notify(session: Session, today: date | None = None) -> list[dict]:
    """Avisa de cada umbral cruzado este mes que aún no se había avisado.

    Si de golpe se cruzan los dos (80 y 100), sale un solo aviso: el de pasarse.
    Devuelve los mensajes enviados (o que se habrían enviado sin dispositivos).
    """
    from . import avisos  # aquí: avisos usa a su vez cosas de este módulo

    st = status(session, today=today)
    done = {(a.category_id, a.level) for a in session.query(db.BudgetAlert).filter_by(mes=st["mes"])}
    pending = []
    for item in st["items"]:
        if not item["limite"]:
            continue
        new = {lv for lv in _reached(item) if (item["category_id"], lv) not in done}
        if not new:
            continue
        for lv in new:
            session.add(db.BudgetAlert(category_id=item["category_id"], mes=st["mes"], level=lv))
        pending.append((item["category_id"], max(new), _message(item, max(new), st)))
    session.commit()
    # Al centro de avisos y a los dispositivos (RF-029), si el tipo está activado.
    messages = []
    for cid, lv, m in pending:
        n = m["notification"]
        url = n["data"]["onActionClick"]["default"]["url"]
        if avisos.notify(session, "presupuesto", f"presupuesto:{cid}:{st['mes']}:{lv}", n["title"], n["body"], url,
                         tag=n["tag"]):
            messages.append(m)
    return messages


def check_in_background() -> None:
    """Revisa los límites tras un cambio: su propia sesión y sin lanzar nunca (un aviso fallido
    no debe romper lo que acabas de hacer). Se llama DENTRO de la petición: en Vercel no hay
    garantía de que algo siga ejecutándose después de responder."""
    try:
        with SessionLocal() as session:
            if not session.query(db.Category.id).filter(db.Category.budget_mode != "").first():
                return  # sin ningún límite puesto no hay nada que revisar (ahorra consultas)
            check_and_notify(session)
    except Exception as e:
        log.warning("Revisión de presupuestos fallida: %s", e)


def acknowledge(session: Session, category_ids: list[int] | None = None, today: date | None = None) -> None:
    """Al cambiar un límite (o la base): lo ya superado se da por avisado, en silencio."""
    st = status(session, today=today)
    q = session.query(db.BudgetAlert).filter_by(mes=st["mes"])
    if category_ids is not None:
        q = q.filter(db.BudgetAlert.category_id.in_(category_ids))
    q.delete(synchronize_session=False)
    for item in st["items"]:
        if category_ids is not None and item["category_id"] not in category_ids:
            continue
        for lv in _reached(item):
            session.add(db.BudgetAlert(category_id=item["category_id"], mes=st["mes"], level=lv))
    session.commit()
