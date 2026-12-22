"""Centro de avisos (API-018) y preferencias de cada tipo (API-019)."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from .. import avisos, schemas
from ..auth import require_auth
from ..deps import get_db

router = APIRouter(prefix="/api/avisos", tags=["avisos"], dependencies=[Depends(require_auth)])


@router.get("", response_model=schemas.AvisosOut)
def listar(limit: int = Query(default=50, ge=1, le=200), session: Session = Depends(get_db)):
    return avisos.listing(session, limit)


@router.post("/leidos")
def leidos(body: schemas.LeidosIn | None = None, session: Session = Depends(get_db)):
    avisos.mark_read(session, body.ids if body else None)
    return {"no_leidos": avisos.listing(session, 1)["no_leidos"]}


@router.get("/preferencias")
def preferencias(session: Session = Depends(get_db)):
    return avisos.preferences(session)


@router.put("/preferencias")
def guardar_preferencias(body: dict[str, schemas.AvisoPref], session: Session = Depends(get_db)):
    try:
        return avisos.set_preferences(session, {k: v.model_dump() for k, v in body.items()})
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
