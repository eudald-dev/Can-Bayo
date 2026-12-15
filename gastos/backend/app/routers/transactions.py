import json
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from .. import budgets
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


@router.get("/{txn_id}/similares")
def similares(
    txn_id: int,
    clave: str | None = Query(None, max_length=200, description="Texto a buscar en vez del comercio detectado"),
    session: Session = Depends(get_db),
):
    """¿Cuántos movimientos más hay de este comercio o concepto? Sirve para preguntar
    «¿clasifico también los otros N?». Con `clave` cuenta los que contienen ese texto."""
    txn = session.get(db.Transaction, txn_id)
    if txn is None:
        raise HTTPException(status_code=404, detail="Movimiento no encontrado")
    vacio = {"clave": "", "comercio": "", "otros": 0, "pendientes": 0, "ejemplos": [], "generica": False}
    if cat.is_personal_bizum(txn.description, txn.counterparty, txn.amount):
        return {**vacio, "bizum": True}
    key = cat.normalize(clave) if clave is not None else cat.merchant_key(txn.description, txn.counterparty)
    if not key or cat.is_generic_key(key):
        # Demasiado corta o genérica («compra», «pago»…): lo clasificaría todo igual.
        return {**vacio, "clave": key, "comercio": key.title(), "bizum": False, "generica": bool(key)}
    otros = [t for t in cat.same_merchant(session, key) if t.id != txn.id]
    otros.sort(key=lambda t: (t.booking_date or date.min, t.id), reverse=True)
    ejemplos = [
        {
            "texto": t.counterparty or t.description,
            "fecha": t.booking_date.isoformat() if t.booking_date else None,
            "importe": t.amount,
            "categoria": t.category.name if t.category else None,
        }
        for t in otros[:3]
    ]
    return {
        "clave": key,
        "comercio": key.title(),
        "otros": len(otros),
        "pendientes": sum(1 for t in otros if t.status == "pendiente"),
        "ejemplos": ejemplos,
        "bizum": False,
        "generica": False,
    }


@router.get("/inicio")
def inicio(desde: date | None = None, session: Session = Depends(get_db)):
    """Fecha desde la que se guardan movimientos y cuántos hay antes de `desde`."""
    actual = db.data_start(session)
    ref = desde or actual
    antes = session.query(db.Transaction).filter(db.Transaction.booking_date < ref).count() if ref else 0
    return {"desde": actual.isoformat() if actual else None, "anteriores": antes}


@router.put("/inicio")
def set_inicio(body: schemas.DataStartIn, session: Session = Depends(get_db)):
    """Guarda solo desde `desde`: borra lo anterior y, a partir de ahora, la sincronización y
    las importaciones ignoran los movimientos de antes. No se puede deshacer."""
    row = session.get(db.Setting, "inicio_datos")
    value = body.desde.isoformat() if body.desde else ""
    if row is None:
        session.add(db.Setting(key="inicio_datos", value=value))
    else:
        row.value = value
    borrados = 0
    if body.desde:
        borrados = (
            session.query(db.Transaction)
            .filter(db.Transaction.booking_date < body.desde)
            .delete(synchronize_session=False)
        )
    session.commit()
    budgets.check_in_background()
    return {"desde": value or None, "borrados": borrados}


@router.get("/coincidencias")
def coincidencias(texto: str = Query(..., max_length=200), session: Session = Depends(get_db)):
    """¿Cuántos movimientos contienen este texto? (para «clasificar todos los resultados»)."""
    key = cat.normalize(texto)
    if not key or cat.is_generic_key(key):
        return {"clave": key, "total": 0, "pendientes": 0, "generica": bool(key)}
    txns = cat.same_merchant(session, key)
    return {"clave": key, "total": len(txns), "pendientes": sum(1 for t in txns if t.status == "pendiente"),
            "generica": False}


@router.delete("/{txn_id}")
def borrar(txn_id: int, session: Session = Depends(get_db)):
    """Borra un movimiento. Queda apuntado para que no vuelva al sincronizar o importar, y se
    puede deshacer con /restaurar."""
    txn = session.get(db.Transaction, txn_id)
    if txn is None:
        raise HTTPException(status_code=404, detail="Movimiento no encontrado")
    data = {
        "booking_date": txn.booking_date.isoformat() if txn.booking_date else None,
        "value_date": txn.value_date.isoformat() if txn.value_date else None,
        "amount": txn.amount, "currency": txn.currency, "description": txn.description,
        "counterparty": txn.counterparty, "mcc": txn.mcc, "bank_status": txn.bank_status,
        "category_id": txn.category_id, "status": txn.status,
    }
    session.merge(db.DeletedTransaction(account_id=txn.account_id, external_id=txn.external_id,
                                        data=json.dumps(data)))
    session.delete(txn)
    session.commit()
    budgets.check_in_background()
    return {"ok": True, "account_id": txn.account_id, "external_id": txn.external_id}


@router.post("/restaurar")
def restaurar(body: schemas.RestoreIn, session: Session = Depends(get_db)):
    """Deshace un borrado."""
    dead = session.get(db.DeletedTransaction, (body.account_id, body.external_id))
    if dead is None:
        raise HTTPException(status_code=404, detail="No hay nada que restaurar")
    d = json.loads(dead.data or "{}")
    for k in ("booking_date", "value_date"):
        d[k] = date.fromisoformat(d[k]) if d.get(k) else None
    if d.get("category_id") and session.get(db.Category, d["category_id"]) is None:
        d["category_id"], d["status"] = None, "pendiente"
    session.add(db.Transaction(account_id=body.account_id, external_id=body.external_id, **d))
    session.delete(dead)
    session.commit()
    return {"ok": True}


@router.post("/mover-comercio")
def mover_comercio(body: schemas.MoveMerchantIn, session: Session = Depends(get_db)):
    """Todo lo de un comercio a otra categoría (p. ej. todo «Catering Sol» a «Comida»)."""
    if session.get(db.Category, body.category_id) is None:
        raise HTTPException(status_code=404, detail="Categoría no encontrada")
    if body.clave.startswith("bizum:"):
        raise HTTPException(status_code=400, detail="Los Bizum a personas se clasifican uno a uno")
    n = cat.move_merchant(session, cat.normalize(body.clave), body.category_id,
                          learn=body.aprender, only_pending=body.solo_pendientes)
    if n == 0:
        raise HTTPException(status_code=404, detail="No hay movimientos de ese comercio")
    budgets.check_in_background()
    return {"cambiados": n, "comercio": body.clave.title()}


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
        cat.learn_rule(session, txn.counterparty, txn.description, body.category_id, txn.amount)
        # Lo aprendido se aplica ya a los demás pendientes parecidos.
        cat.reclassify_pending(session)
    budgets.check_in_background()  # ¿has cruzado algún límite del mes? (dentro de la petición)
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
