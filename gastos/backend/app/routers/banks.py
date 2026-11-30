from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import database as db
from .. import gocardless as gc
from .. import schemas
from ..auth import require_auth
from ..deps import get_db

router = APIRouter(prefix="/api/banks", tags=["banks"], dependencies=[Depends(require_auth)])


@router.get("/institutions", response_model=list[schemas.InstitutionOut])
def institutions(country: str | None = None):
    try:
        data = gc.client.list_institutions(country)
    except gc.GoCardlessError as e:
        raise HTTPException(status_code=502, detail=str(e))
    # Añadimos el banco sandbox al principio para poder probar.
    result = [{"id": gc.SANDBOX_INSTITUTION_ID, "name": "🧪 Banco de pruebas (Sandbox)", "logo": ""}]
    result += [{"id": i["id"], "name": i["name"], "logo": i.get("logo", "")} for i in data]
    return result


@router.post("/connect", response_model=schemas.ConnectOut)
def connect(body: schemas.ConnectIn, session: Session = Depends(get_db)):
    try:
        req = gc.client.create_requisition(body.institution_id)
    except gc.GoCardlessError as e:
        raise HTTPException(status_code=502, detail=str(e))

    row = db.Requisition(
        id=req["id"],
        reference=req.get("reference", ""),
        institution_id=body.institution_id,
        institution_name=body.institution_name,
        status=req.get("status", "CR"),
        link=req.get("link", ""),
    )
    session.merge(row)
    session.commit()
    return {"requisition_id": req["id"], "link": req["link"]}


@router.post("/callback/{requisition_id}", response_model=list[schemas.AccountOut])
def callback(requisition_id: str, session: Session = Depends(get_db)):
    """Lo llama el frontend cuando el banco redirige de vuelta."""
    row = session.get(db.Requisition, requisition_id)
    if row is None:
        raise HTTPException(status_code=404, detail="Requisition desconocida")
    try:
        accounts = gc.link_requisition_accounts(session, row)
        for acc in accounts:
            gc.sync_account(session, acc)
    except gc.GoCardlessError as e:
        raise HTTPException(status_code=502, detail=str(e))
    return accounts


@router.get("/accounts", response_model=list[schemas.AccountOut])
def accounts(session: Session = Depends(get_db)):
    return session.query(db.Account).all()


@router.post("/sync")
def sync_all(session: Session = Depends(get_db)):
    """Trae movimientos nuevos de todas las cuentas. Llámalo al abrir la app
    o déjalo en un cron cada pocas horas."""
    total_new = 0
    errors = []
    for acc in session.query(db.Account).all():
        try:
            total_new += gc.sync_account(session, acc)
        except gc.GoCardlessError as e:
            errors.append({"account": acc.id, "error": str(e)})
    return {"nuevos": total_new, "errores": errors}


@router.get("/consents")
def consents(session: Session = Depends(get_db)):
    """Estado de los consentimientos PSD2 (para avisar de la caducidad a 90 días)."""
    out = []
    for r in session.query(db.Requisition).all():
        out.append(
            {
                "requisition_id": r.id,
                "banco": r.institution_name or r.institution_id,
                "status": r.status,
                "caduca": r.expires_at.isoformat() if r.expires_at else None,
            }
        )
    return out
