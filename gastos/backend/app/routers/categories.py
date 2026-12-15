from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from .. import categorization as catalog
from .. import database as db
from .. import schemas
from ..auth import require_auth
from ..deps import get_db

router = APIRouter(
    prefix="/api/categories", tags=["categories"], dependencies=[Depends(require_auth)]
)


@router.get("", response_model=list[schemas.CategoryOut])
def list_categories(session: Session = Depends(get_db)):
    uso = dict(
        session.query(db.Transaction.category_id, func.count(db.Transaction.id))
        .filter(db.Transaction.category_id.isnot(None))
        .group_by(db.Transaction.category_id)
        .all()
    )
    # Orden con sentido: por grupos del catálogo (comida, moverse, casa…) y las tuyas al final.
    cats = sorted(session.query(db.Category).all(), key=lambda c: (catalog.catalog_info(c.name)[0], c.name.lower()))
    return [
        schemas.CategoryOut(
            id=c.id, name=c.name, emoji=c.emoji, color=c.color, kind=c.kind, uso=uso.get(c.id, 0),
            is_system=bool(c.is_system), grupo=catalog.catalog_info(c.name)[1],
        )
        for c in cats
    ]


@router.post("", response_model=schemas.CategoryOut)
def create_category(body: schemas.CategoryIn, session: Session = Depends(get_db)):
    if session.query(db.Category).filter_by(name=body.name).first():
        raise HTTPException(status_code=409, detail="Ya existe una categoría con ese nombre")
    cat = db.Category(**body.model_dump())
    session.add(cat)
    session.commit()
    session.refresh(cat)
    return cat


@router.put("/{category_id}", response_model=schemas.CategoryOut)
def update_category(category_id: int, body: schemas.CategoryIn, session: Session = Depends(get_db)):
    cat = session.get(db.Category, category_id)
    if cat is None:
        raise HTTPException(status_code=404, detail="Categoría no encontrada")
    for k, v in body.model_dump().items():
        setattr(cat, k, v)
    session.commit()
    session.refresh(cat)
    return cat


@router.delete("/{category_id}")
def delete_category(category_id: int, session: Session = Depends(get_db)):
    cat = session.get(db.Category, category_id)
    if cat is None:
        raise HTTPException(status_code=404, detail="Categoría no encontrada")
    if cat.is_system:
        raise HTTPException(status_code=400, detail="No se pueden borrar las categorías del sistema")
    # Los movimientos de esta categoría vuelven a pendiente.
    for txn in session.query(db.Transaction).filter_by(category_id=category_id).all():
        txn.category_id = None
        txn.status = "pendiente"
    session.query(db.Rule).filter_by(category_id=category_id).delete()
    session.query(db.BudgetAlert).filter_by(category_id=category_id).delete()
    session.delete(cat)
    session.commit()
    return {"ok": True}
