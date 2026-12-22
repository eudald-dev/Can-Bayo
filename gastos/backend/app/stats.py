"""Cuentas compartidas por el Resumen, el detalle de categoría y los presupuestos."""

from __future__ import annotations

import calendar
import re
from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy.orm import Session, joinedload

from . import categorization as cat
from . import database as db
from .fx import eur_of

PENDIENTE = {"category_id": None, "category_name": "Sin clasificar", "emoji": "⏳", "color": "#CBD5E1"}


def split(txns) -> tuple[list[dict], list[dict]]:
    """Reparte los movimientos en (gastos, ingresos) por categoría, de mayor a menor.

    - Los traspasos entre tus cuentas (categorías de tipo "traspaso") no cuentan: pasar
      dinero del Sabadell a Revolut no es ni gastar ni ganar.
    - Dentro de una categoría los movimientos se compensan: una devolución resta del gasto
      de su categoría y lo cobrado en apuestas resta de lo apostado. El neto va a gastos si
      es negativo y a ingresos si es positivo. Cada fila lleva también lo que entró y lo
      que salió («Sale 3.000 · Entra 3.500 → +500»).
    - Lo pendiente (sin categoría) va por el signo de cada movimiento.
    """
    flows: dict[int, list[float]] = defaultdict(lambda: [0.0, 0.0])  # [entradas, salidas]
    count: dict[int, int] = defaultdict(int)
    cats: dict[int, db.Category] = {}
    pend = {"out": [0.0, 0], "in": [0.0, 0]}
    for t in txns:
        amount = eur_of(t)
        if amount is None:  # otra moneda sin cambio disponible: fuera de las sumas (RN-010)
            continue
        c = t.category
        if c is None:
            side = pend["out" if amount < 0 else "in"]
            side[0] += abs(amount)
            side[1] += 1
            continue
        if c.kind == "traspaso":
            continue
        flows[c.id][0 if amount > 0 else 1] += abs(amount)
        count[c.id] += 1
        cats[c.id] = c

    gastos: list[dict] = []
    ingresos: list[dict] = []
    for cid, (entra, sale) in flows.items():
        n = round(entra - sale, 2)
        if n == 0:
            continue
        c = cats[cid]
        row = {"category_id": cid, "category_name": c.name, "emoji": c.emoji, "color": c.color,
               "total": abs(n), "count": count[cid], "entradas": round(entra, 2), "salidas": round(sale, 2)}
        (gastos if n < 0 else ingresos).append(row)
    for key, bucket in (("out", gastos), ("in", ingresos)):
        total, n = pend[key]
        if n:
            total = round(total, 2)
            bucket.append({**PENDIENTE, "total": total, "count": n,
                           "entradas": total if key == "in" else 0.0, "salidas": total if key == "out" else 0.0})
    gastos.sort(key=lambda b: b["total"], reverse=True)
    ingresos.sort(key=lambda b: b["total"], reverse=True)
    return gastos, ingresos


def spent_by_category(txns) -> dict[int, float]:
    """Gasto neto por categoría (solo las que salen en gastos)."""
    gastos, _ = split(txns)
    return {b["category_id"]: b["total"] for b in gastos if b["category_id"] is not None}


def transactions(session: Session, desde: date | None = None, hasta: date | None = None,
                 category_id: int | None = None) -> list[db.Transaction]:
    q = session.query(db.Transaction).options(joinedload(db.Transaction.category))
    if desde:
        q = q.filter(db.Transaction.booking_date >= desde)
    if hasta:
        q = q.filter(db.Transaction.booking_date <= hasta)
    if category_id is not None:
        q = q.filter(db.Transaction.category_id == category_id)
    return q.all()


def cumulative_flows(txns, start: date, days: int) -> tuple[list[float], list[float]]:
    """(gasto, ingreso) acumulados al final de cada día de un tramo (`start` y `days` días),
    contados igual que `split`: neto por categoría (una devolución resta de su categoría), sin
    traspasos, en euros, y lo pendiente por su signo. Los últimos valores coinciden con los
    totales de gastos e ingresos de `split` para esos movimientos (RNF-012)."""
    by_day: dict[int, list[tuple[int, float]]] = defaultdict(list)
    pend_out = [0.0] * days
    pend_in = [0.0] * days
    for t in txns:
        amount = eur_of(t)
        if amount is None or not t.booking_date:
            continue
        i = (t.booking_date - start).days
        if not 0 <= i < days:
            continue
        c = t.category
        if c is None:
            if amount < 0:
                pend_out[i] += -amount
            else:
                pend_in[i] += amount
            continue
        if c.kind == "traspaso":
            continue
        by_day[i].append((c.id, amount))
    running: dict[int, float] = defaultdict(float)
    po = pi = 0.0
    spend, income = [], []
    for i in range(days):
        for cid, amount in by_day.get(i, []):
            running[cid] += amount
        po += pend_out[i]
        pi += pend_in[i]
        spend.append(round(sum(-v for v in running.values() if v < 0) + po, 2))
        income.append(round(sum(v for v in running.values() if v > 0) + pi, 2))
    return spend, income


def cumulative_spend(txns, start: date, days: int) -> list[float]:
    """Gasto acumulado al final de cada día (ver `cumulative_flows`)."""
    return cumulative_flows(txns, start, days)[0]


def month_cumulative(session: Session, mes: str) -> list[float]:
    """Curva del gasto acumulado de un mes, un valor por día."""
    start, end = month_bounds(mes)
    return cumulative_spend(transactions(session, start, end), start, (end - start).days + 1)


def _previous_months(session: Session, mes: str, n: int) -> list[tuple[str, date, int, list]]:
    """Los `n` meses completos anteriores a `mes` (del más reciente al más antiguo), con sus
    movimientos: (clave, primer día, días, movimientos). Una sola consulta."""
    start, _ = month_bounds(mes)
    txns = transactions(session, add_months(start, -n), start - timedelta(days=1))
    by_month: dict[str, list] = defaultdict(list)
    for t in txns:
        by_month[month_key(t.booking_date)].append(t)
    out = []
    for i in range(1, n + 1):
        k = month_key(add_months(start, -i))
        s, e = month_bounds(k)
        out.append((k, s, (e - s).days + 1, by_month.get(k, [])))
    return out


def _normal_from(prev: list[tuple[str, date, int, list]], days: int) -> tuple[list[float], list]:
    """Media de las curvas de los meses con gasto, alineadas por día (un mes más corto repite su
    último valor). Devuelve (curva, meses usados)."""
    curves, used = [], []
    for item in prev:
        _, s, d, txns = item
        cur = cumulative_spend(txns, s, d)
        if cur and cur[-1] > 0:
            curves.append([cur[min(x, len(cur) - 1)] for x in range(days)])
            used.append(item)
    if not curves:
        return [], []
    return [round(sum(c[x] for c in curves) / len(curves), 2) for x in range(days)], used


def normal_cumulative(session: Session, mes: str, n: int = 6) -> tuple[list[float], int]:
    """«Mes normal»: media de las curvas de los `n` meses completos anteriores con gasto,
    alineadas por día. Devuelve (curva, meses usados)."""
    start, end = month_bounds(mes)
    curve, used = _normal_from(_previous_months(session, mes, n), (end - start).days + 1)
    return curve, len(used)


def month_report(session: Session, mes: str, today: date | None = None, n: int = 6) -> dict:
    """Informe de un mes (API-017): gasto e ingreso de cada día, curvas acumuladas del mes, del
    anterior y de un mes normal, y cada categoría frente a su media.

    Todo sale de las mismas cuentas que el Resumen (RNF-012): el gasto de cada día es lo que
    sube la curva ese día (una devolución puede dejarlo en negativo) y la suma de los días es el
    total del mes. En el mes en curso, la media de cada categoría es la de los meses anteriores
    hasta el mismo día, para comparar lo comparable."""
    today = today or date.today()
    start, end = month_bounds(mes)
    dias_mes = (end - start).days + 1
    hoy = today.day if month_key(today) == mes else None

    txns = transactions(session, start, end)
    spend, income = cumulative_flows(txns, start, dias_mes)
    counts = [0] * dias_mes
    for t in txns:
        if eur_of(t) is not None:
            counts[(t.booking_date - start).days] += 1
    dias = []
    for i in range(dias_mes):
        dias.append({
            "dia": i + 1,
            "gasto": round(spend[i] - (spend[i - 1] if i else 0.0), 2) + 0.0,  # + 0.0: nunca «-0.0»
            "ingreso": round(income[i] - (income[i - 1] if i else 0.0), 2) + 0.0,
            "movimientos": counts[i],
        })

    prev = _previous_months(session, mes, n)
    normal, used = _normal_from(prev, dias_mes)
    _, s1, d1, t1 = prev[0]
    anterior = cumulative_spend(t1, s1, d1)

    # Cada categoría frente a su media en los mismos meses que el «mes normal».
    sums: dict[int, float] = defaultdict(float)
    for _, _, _, mt in used:
        if hoy:
            mt = [t for t in mt if t.booking_date.day <= hoy]
        for cid, v in spent_by_category(mt).items():
            sums[cid] += v
    gastos, _ = split(txns)
    categorias = []
    for b in gastos:
        if b["category_id"] is None:
            continue
        media = round(sums.get(b["category_id"], 0.0) / len(used), 2) if used else 0.0
        categorias.append({
            "category_id": b["category_id"], "nombre": b["category_name"], "color": b["color"],
            "emoji": b["emoji"], "total": b["total"], "media": media,
            "diferencia": round(b["total"] - media, 2),
        })

    return {
        "mes": mes, "dias_mes": dias_mes, "hoy": hoy, "dias": dias,
        "acumulado": spend[:hoy] if hoy else spend,
        "acumulado_anterior": anterior,
        "acumulado_normal": normal,
        "categorias": categorias,
        "meses_normal": len(used),
    }


# ---------------------------------------------------------------------------
# Fechas
# ---------------------------------------------------------------------------
def month_key(d: date) -> str:
    return f"{d.year:04d}-{d.month:02d}"


def add_months(d: date, n: int) -> date:
    """Suma (o resta) meses conservando el día cuando existe (31 → último día del mes)."""
    m = d.month - 1 + n
    y, m = d.year + m // 12, m % 12 + 1
    return date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def month_bounds(mes: str) -> tuple[date, date]:
    y, m = int(mes[:4]), int(mes[5:7])
    return date(y, m, 1), date(y, m, calendar.monthrange(y, m)[1])


def last_months(n: int, today: date | None = None) -> list[str]:
    """Los últimos n meses, del más antiguo al actual."""
    today = today or date.today()
    first = today.replace(day=1)
    return [month_key(add_months(first, -i)) for i in range(n - 1, -1, -1)]


def previous_window(desde: date | None, hasta: date | None) -> tuple[date, date] | None:
    """El periodo con el que comparar.

    Si empieza en día 1 (este mes, 3 meses, este año, un mes elegido) se compara con el
    mismo tramo tantos meses atrás como abarca: «este mes hasta el día 9» contra «el mes
    pasado hasta el día 9». Si no, con los mismos días justo antes.
    """
    if not desde or not hasta or hasta < desde:
        return None
    if desde.day == 1:
        n = (hasta.year - desde.year) * 12 + hasta.month - desde.month + 1
        prev_hasta = add_months(hasta, -n)
        if hasta.day == calendar.monthrange(hasta.year, hasta.month)[1]:  # mes completo
            prev_hasta = prev_hasta.replace(day=calendar.monthrange(prev_hasta.year, prev_hasta.month)[1])
        return add_months(desde, -n), prev_hasta
    days = (hasta - desde).days + 1
    return desde - timedelta(days=days), desde - timedelta(days=1)


# ---------------------------------------------------------------------------
# Comercios
# ---------------------------------------------------------------------------
_BIZUM_PREFIX = re.compile(r"^(?:pago bizum|bizum payment to:?|bizum enviado|envio bizum)\s*")


def merchant_label(description: str, counterparty: str = "", amount: float | None = None) -> tuple[str, str]:
    """(clave para agrupar, nombre para enseñar) del comercio de un movimiento."""
    if cat.is_personal_bizum(description, counterparty, amount):
        who = _BIZUM_PREFIX.sub("", cat.normalize(counterparty or description)).strip(" .")
        return f"bizum:{who}", f"Bizum · {who.title()}"
    key = cat.merchant_key(description, counterparty) or cat.normalize(description)[:40]
    return key, key.title()


def top_merchants(txns, limit: int = 6, sign: int = -1) -> list[dict]:
    """Comercios donde más se va (sign=-1) o de donde más entra (sign=1), en neto.

    Sin traspasos. Cada comercio lleva la categoría en la que más veces aparece.
    """
    groups: dict[str, dict] = {}
    for t in txns:
        c = t.category
        if c is not None and c.kind == "traspaso":
            continue
        amount = eur_of(t)
        if amount is None:
            continue
        key, label = merchant_label(t.description, t.counterparty, t.amount)
        g = groups.setdefault(key, {"clave": key, "nombre": label, "net": 0.0, "count": 0,
                                    "cats": defaultdict(int)})
        g["net"] += amount
        g["count"] += 1
        g["cats"][c.id if c else None] += 1
    cats = {c.id: c for t in txns if (c := t.category) is not None}
    out = []
    for g in groups.values():
        value = round(sign * g["net"], 2)
        if value <= 0:
            continue
        cid = max(g["cats"], key=g["cats"].get)
        c = cats.get(cid)
        out.append({
            "clave": g["clave"], "nombre": g["nombre"], "total": value, "count": g["count"],
            "category_id": cid,
            "category_name": c.name if c else PENDIENTE["category_name"],
            "emoji": c.emoji if c else PENDIENTE["emoji"],
            "color": c.color if c else PENDIENTE["color"],
        })
    out.sort(key=lambda m: m["total"], reverse=True)
    return out[:limit]


# ---------------------------------------------------------------------------
# Mes a mes: categoría × mes con lo que entra, lo que sale y el neto
# ---------------------------------------------------------------------------
def month_flows(txns, keys: list[str]) -> dict:
    """{(category_id | None, mes): [entradas, salidas, nº]} sin traspasos."""
    out: dict = defaultdict(lambda: [0.0, 0.0, 0])
    wanted = set(keys)
    for t in txns:
        c = t.category
        if c is not None and c.kind == "traspaso":
            continue
        k = month_key(t.booking_date)
        amount = eur_of(t)
        if k not in wanted or amount is None:
            continue
        cell = out[(c.id if c else None, k)]
        cell[0 if amount > 0 else 1] += abs(amount)
        cell[2] += 1
    return out


def matrix(session: Session, meses: int = 6, today: date | None = None) -> dict:
    """Lo que entra y sale de cada categoría cada mes, y el balance de cada mes.

    Los totales del mes cuadran con el Resumen: se suma el neto de cada categoría.
    """
    keys = last_months(meses, today)
    txns = transactions(session, month_bounds(keys[0])[0], month_bounds(keys[-1])[1])
    flows = month_flows(txns, keys)
    cats = {c.id: c for c in session.query(db.Category).all()}

    rows = []
    for cid in {cid for cid, _ in flows}:
        c = cats.get(cid)
        valores = []
        for k in keys:
            e, s_, n = flows.get((cid, k), (0.0, 0.0, 0))
            valores.append({"mes": k, "entradas": round(e, 2), "salidas": round(s_, 2),
                            "neto": round(e - s_, 2), "count": n})
        entra = round(sum(v["entradas"] for v in valores), 2)
        sale = round(sum(v["salidas"] for v in valores), 2)
        rows.append({
            "category_id": cid,
            "name": c.name if c else PENDIENTE["category_name"],
            "emoji": c.emoji if c else PENDIENTE["emoji"],
            "color": c.color if c else PENDIENTE["color"],
            "kind": c.kind if c else "pendiente",
            "entradas": entra, "salidas": sale, "neto": round(entra - sale, 2),
            "media": round((entra - sale) / len(keys), 2),
            "valores": valores,
        })
    # Primero lo que entra (ingresos), luego lo que sale; dentro, por volumen. Pendiente al final.
    order = {"ingreso": 0, "gasto": 1, "pendiente": 2}
    rows.sort(key=lambda r: (order.get(r["kind"], 1), -(r["entradas"] + r["salidas"])))

    totales = []
    for k in keys:
        month_txns = [t for t in txns if month_key(t.booking_date) == k]
        g, i = split(month_txns)
        gastos = round(sum(b["total"] for b in g), 2)
        ingresos = round(sum(b["total"] for b in i), 2)
        totales.append({"mes": k, "gastos": gastos, "ingresos": ingresos, "balance": round(ingresos - gastos, 2)})
    return {"meses": keys, "filas": rows, "totales": totales}
