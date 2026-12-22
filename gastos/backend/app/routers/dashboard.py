from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from .. import budgets
from .. import database as db
from .. import schemas, stats
from ..fx import eur_of
from ..auth import require_auth
from ..deps import get_db
from ..stats import split  # noqa: F401  (se usa desde los tests y otros módulos)

router = APIRouter(
    prefix="/api/dashboard", tags=["dashboard"], dependencies=[Depends(require_auth)]
)


@router.get("", response_model=schemas.DashboardOut)
def dashboard(
    desde: date | None = None,
    hasta: date | None = None,
    session: Session = Depends(get_db),
):
    txns = stats.transactions(session, desde, hasta)
    gastos, ingresos = stats.split(txns)
    total_gastos = sum(b["total"] for b in gastos)
    total_ingresos = sum(b["total"] for b in ingresos)
    pendientes = sum(1 for t in txns if t.status == "pendiente")

    # Comparación con el periodo anterior equivalente (p. ej. el mes pasado hasta el mismo día).
    total_prev = None
    prev = stats.previous_window(desde, hasta or date.today()) if desde else None
    if prev:
        prev_gastos, _ = stats.split(stats.transactions(session, *prev))
        by_cat = {b["category_id"]: b["total"] for b in prev_gastos}
        for b in gastos:
            b["anterior"] = by_cat.get(b["category_id"], 0.0)
        total_prev = round(sum(b["total"] for b in prev_gastos), 2)

    return {
        "desde": desde,
        "hasta": hasta,
        "total_gastos": round(total_gastos, 2),
        "total_ingresos": round(total_ingresos, 2),
        "balance": round(total_ingresos - total_gastos, 2),
        "pendientes": pendientes,
        "por_categoria": gastos,
        "por_categoria_ingresos": ingresos,
        "total_gastos_anterior": total_prev,
        "comercios": stats.top_merchants(txns, limit=6),
    }


@router.get("/mensual", response_model=list[schemas.MonthTotal])
def mensual(meses: int = 6, session: Session = Depends(get_db)):
    """Gastos e ingresos de los últimos `meses` meses (incluido el actual), sin huecos.

    Se cuentan igual que en el Resumen (`stats.split`): sin traspasos y con las
    devoluciones compensadas dentro de su categoría.
    """
    meses = max(1, min(meses, 24))
    keys = stats.last_months(meses)
    by_month: dict[str, list] = {k: [] for k in keys}
    for t in stats.transactions(session, stats.month_bounds(keys[0])[0]):
        k = stats.month_key(t.booking_date)
        if k in by_month:
            by_month[k].append(t)
    out = []
    for k, txns in by_month.items():
        gastos, ingresos = stats.split(txns)
        out.append({
            "mes": k,
            "gastos": round(sum(b["total"] for b in gastos), 2),
            "ingresos": round(sum(b["total"] for b in ingresos), 2),
        })
    return out


@router.get("/mes", response_model=schemas.MesOut)
def informe_mes(
    mes: str | None = Query(default=None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$"),
    session: Session = Depends(get_db),
):
    """Informe del mes (API-017): días, curvas acumuladas y categorías frente a su media."""
    return stats.month_report(session, mes or stats.month_key(date.today()))


@router.get("/matriz", response_model=schemas.MatrixOut)
def matriz(meses: int = 6, session: Session = Depends(get_db)):
    """Mes a mes: lo que entra y sale de cada categoría cada mes (sin traspasos)."""
    return stats.matrix(session, max(1, min(meses, 24)))


@router.get("/categoria/{category_id}", response_model=schemas.CategoryDetail)
def categoria(
    category_id: int,
    desde: date | None = None,
    hasta: date | None = None,
    session: Session = Depends(get_db),
):
    """Todo de una categoría: cuánto, en qué comercios, cómo va mes a mes y su límite."""
    c = session.get(db.Category, category_id)
    if c is None:
        raise HTTPException(status_code=404, detail="Categoría no encontrada")
    sign = 1 if c.kind == "ingreso" else -1  # gasto (y traspaso) se miden en positivo

    txns = stats.transactions(session, desde, hasta, category_id)
    txns = [t for t in txns if eur_of(t) is not None]  # todo en euros (RN-010)
    entradas = round(sum(eur_of(t) for t in txns if eur_of(t) > 0), 2)
    salidas = round(-sum(eur_of(t) for t in txns if eur_of(t) < 0), 2)
    neto = round(entradas - salidas, 2)
    # Ticket medio y el mayor, del lado que define la categoría (gastos, o ingresos).
    side = [abs(eur_of(t)) for t in txns if (eur_of(t) > 0) == (sign > 0) and eur_of(t) != 0]

    anterior = None
    prev = stats.previous_window(desde, hasta or date.today()) if desde else None
    if prev:
        anterior = round(sum(sign * (eur_of(t) or 0) for t in stats.transactions(session, *prev, category_id)), 2)

    keys = stats.last_months(12)
    flows = stats.month_flows(stats.transactions(session, stats.month_bounds(keys[0])[0], None, category_id), keys)
    meses = []
    for k in keys:
        e, s_, n = flows.get((c.id, k), (0.0, 0.0, 0))
        meses.append({"mes": k, "entradas": round(e, 2), "salidas": round(s_, 2), "neto": round(e - s_, 2), "count": n})

    presupuesto = None
    if c.kind == "gasto" and c.budget_mode:
        st = budgets.status(session)
        presupuesto = next((i for i in st["items"] if i["category_id"] == c.id and i["limite"]), None)

    uso = session.query(db.Transaction).filter_by(category_id=c.id).count()
    return {
        "category": schemas.CategoryOut(id=c.id, name=c.name, emoji=c.emoji, color=c.color, kind=c.kind,
                                        uso=uso, is_system=bool(c.is_system)),
        "total": round(sign * neto, 2),
        "neto": neto,
        "entradas": entradas,
        "salidas": salidas,
        "count": len(txns),
        "ticket_medio": round(sum(side) / len(side), 2) if side else 0.0,
        "maximo": round(max(side), 2) if side else 0.0,
        "anterior": anterior,
        "comercios": stats.top_merchants(txns, limit=12, sign=sign),
        "meses": meses,
        "presupuesto": presupuesto,
    }
