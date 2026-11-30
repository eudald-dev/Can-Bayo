from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .. import database as db
from .. import enablebanking as eb
from .. import schemas
from ..auth import require_auth
from ..config import get_settings
from ..deps import get_db

router = APIRouter(prefix="/api/eb", tags=["enable-banking"], dependencies=[Depends(require_auth)])
settings = get_settings()


class ConnectIn(BaseModel):
    aspsp_name: str
    country: str = "ES"


class ConnectOut(BaseModel):
    url: str
    authorization_id: str = ""
    state: str = ""


class CallbackIn(BaseModel):
    code: str
    state: str = ""


@router.get("/status")
def status():
    return {"configured": settings.enable_configured, "application_id": settings.enable_application_id}


@router.get("/aspsps")
def aspsps(country: str = "ES"):
    try:
        data = eb.client.list_aspsps(country)
    except eb.EnableBankingError as e:
        raise HTTPException(status_code=502, detail=str(e))
    return [
        {"name": a.get("name", ""), "country": a.get("country", country), "logo": a.get("logo", "")}
        for a in data
    ]


@router.post("/connect", response_model=ConnectOut)
def connect(body: ConnectIn):
    try:
        resp = eb.client.start_auth(body.aspsp_name, body.country)
    except eb.EnableBankingError as e:
        raise HTTPException(status_code=502, detail=str(e))
    return {
        "url": resp.get("url", ""),
        "authorization_id": resp.get("authorization_id", ""),
        "state": resp.get("state", ""),
    }


@router.post("/callback", response_model=list[schemas.AccountOut])
def callback(body: CallbackIn, session: Session = Depends(get_db)):
    try:
        accounts = eb.register_session_accounts(session, body.code)
        for acc in accounts:
            eb.sync_account(session, acc)
    except eb.EnableBankingError as e:
        raise HTTPException(status_code=502, detail=str(e))
    return accounts


@router.post("/sync")
def sync_all(session: Session = Depends(get_db)):
    total_new = 0
    errors = []
    # Sincroniza solo las cuentas de Enable Banking (las que tienen IBAN o uid propio).
    for acc in session.query(db.Account).all():
        if acc.id.startswith("csv:"):
            continue
        try:
            total_new += eb.sync_account(session, acc)
        except eb.EnableBankingError as e:
            errors.append({"account": acc.id, "error": str(e)})
    return {"nuevos": total_new, "errores": errors}
