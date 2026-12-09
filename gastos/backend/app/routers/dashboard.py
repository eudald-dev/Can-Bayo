from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import database as db
from .. import schemas
from ..auth import require_auth
from ..deps import get_db

router = APIRouter(
    prefix="/api/dashboard", tags=["dashboard"], dependencies=[Depends(require_auth)]
)


@router.get("", response_model=schemas.DashboardOut)
def dashboard(
    desde: date | None = None,
    hasta: date | None = None,
    session: Session = Depends(get_db),
):
    q = session.query(db.Transaction)
    if desde:
        q = q.filter(db.Transaction.booking_date >= desde)
    if hasta:
        q = q.filter(db.Transaction.booking_date <= hasta)
    txns = q.all()

    total_gastos = sum(-t.amount for t in txns if t.amount < 0)
    total_ingresos = sum(t.amount for t in txns if t.amount > 0)
    pendientes = sum(1 for t in txns if t.status == "pendiente")

    # Agregado por categoría (solo gastos).
    buckets: dict[int | None, dict] = {}
    for t in txns:
        if t.amount >= 0:
            continue
        key = t.category_id
        if key not in buckets:
            if t.category:
                buckets[key] = {
                    "category_id": key,
                    "category_name": t.category.name,
                    "emoji": t.category.emoji,
                    "color": t.category.color,
                    "total": 0.0,
                    "count": 0,
                }
            else:
                buckets[key] = {
                    "category_id": None,
                    "category_name": "Pendiente",
                    "emoji": "⏳",
                    "color": "#CFD8DC",
                    "total": 0.0,
                    "count": 0,
                }
        buckets[key]["total"] += -t.amount
        buckets[key]["count"] += 1

    por_categoria = sorted(buckets.values(), key=lambda b: b["total"], reverse=True)

    return {
        "desde": desde,
        "hasta": hasta,
        "total_gastos": round(total_gastos, 2),
        "total_ingresos": round(total_ingresos, 2),
        "balance": round(total_ingresos - total_gastos, 2),
        "pendientes": pendientes,
        "por_categoria": [schemas.DashboardCategory(**b) for b in por_categoria],
    }


@router.get("/mensual", response_model=list[schemas.MonthTotal])
def mensual(meses: int = 6, session: Session = Depends(get_db)):
    """Gastos e ingresos de los últimos `meses` meses (incluido el actual), sin huecos."""
    meses = max(1, min(meses, 24))
    today = date.today()
    keys = []
    y, m = today.year, today.month
    for _ in range(meses):
        keys.append(f"{y:04d}-{m:02d}")
        y, m = (y, m - 1) if m > 1 else (y - 1, 12)
    keys.reverse()
    first = date(int(keys[0][:4]), int(keys[0][5:]), 1)

    totals = {k: {"gastos": 0.0, "ingresos": 0.0} for k in keys}
    q = session.query(db.Transaction.booking_date, db.Transaction.amount).filter(
        db.Transaction.booking_date >= first
    )
    for booking_date, amount in q:
        k = booking_date.strftime("%Y-%m")
        if k not in totals:
            continue
        if amount < 0:
            totals[k]["gastos"] += -amount
        else:
            totals[k]["ingresos"] += amount
    return [
        {"mes": k, "gastos": round(v["gastos"], 2), "ingresos": round(v["ingresos"], 2)}
        for k, v in totals.items()
    ]
