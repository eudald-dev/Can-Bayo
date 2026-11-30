from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from .. import categorization as cat
from .. import database as db
from .. import schemas
from ..auth import require_auth
from ..deps import get_db

router = APIRouter(
    prefix="/api/transactions", tags=["transactions"], dependencies=[Depends(require_auth)]
)


@router.get("", response_model=list[schemas.TransactionOut])
def list_transactions(
    status: str | None = Query(None, description="pendiente | auto | manual"),
    category_id: int | None = None,
    account_id: str | None = None,
    desde: date | None = None,
    hasta: date | None = None,
    limit: int = 200,
    session: Session = Depends(get_db),
):
    q = session.query(db.Transaction)
    if status:
        q = q.filter(db.Transaction.status == status)
    if category_id is not None:
        q = q.filter(db.Transaction.category_id == category_id)
    if account_id:
        q = q.filter(db.Transaction.account_id == account_id)
    if desde:
        q = q.filter(db.Transaction.booking_date >= desde)
    if hasta:
        q = q.filter(db.Transaction.booking_date <= hasta)
    return q.order_by(db.Transaction.booking_date.desc(), db.Transaction.id.desc()).limit(limit).all()


@router.get("/pendientes", response_model=list[schemas.TransactionOut])
def pendientes(session: Session = Depends(get_db)):
    """La bandeja que revisas al final del día."""
    return (
        session.query(db.Transaction)
        .filter(db.Transaction.status == "pendiente")
        .order_by(db.Transaction.booking_date.desc(), db.Transaction.id.desc())
        .all()
    )


@router.post("/{txn_id}/assign", response_model=schemas.TransactionOut)
def assign(txn_id: int, body: schemas.AssignIn, session: Session = Depends(get_db)):
    txn = session.get(db.Transaction, txn_id)
    if txn is None:
        raise HTTPException(status_code=404, detail="Movimiento no encontrado")
    category = session.get(db.Category, body.category_id)
    if category is None:
        raise HTTPException(status_code=404, detail="Categoría no encontrada")

    txn.category_id = body.category_id
    txn.status = "manual"
    session.commit()

    if body.learn:
        cat.learn_rule(session, txn.counterparty, txn.description, body.category_id)
        # Lo aprendido se aplica ya a los demás pendientes parecidos.
        cat.reclassify_pending(session)
    session.refresh(txn)
    return txn


@router.post("/{txn_id}/unassign", response_model=schemas.TransactionOut)
def unassign(txn_id: int, session: Session = Depends(get_db)):
    txn = session.get(db.Transaction, txn_id)
    if txn is None:
        raise HTTPException(status_code=404, detail="Movimiento no encontrado")
    txn.category_id = None
    txn.status = "pendiente"
    session.commit()
    session.refresh(txn)
    return txn
