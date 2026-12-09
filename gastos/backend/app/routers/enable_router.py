from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from datetime import datetime, timedelta, timezone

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
    """country vacío = todos los países (en Sandbox los bancos de prueba son de FI)."""
    try:
        data = eb.client.list_aspsps(country)
    except eb.EnableBankingError as e:
        raise HTTPException(status_code=502, detail=str(e))
    return [
        {
            "name": a.get("name", ""),
            "country": a.get("country", country),
            "logo": a.get("logo", ""),
            "sandbox": bool(a.get("sandbox")),
        }
        for a in data
    ]


STATE_TTL = timedelta(minutes=30)


@router.post("/connect", response_model=ConnectOut)
def connect(body: ConnectIn, session: Session = Depends(get_db)):
    try:
        resp = eb.client.start_auth(body.aspsp_name, body.country)
    except eb.EnableBankingError as e:
        raise HTTPException(status_code=502, detail=str(e))
    # Guardamos el state en el servidor: el banco puede volver a otro navegador
    # (p. ej. desde su app en el móvil), así que no dependemos del localStorage.
    session.add(db.AuthState(state=resp["state"], aspsp_name=body.aspsp_name))
    session.commit()
    return {
        "url": resp.get("url", ""),
        "authorization_id": resp.get("authorization_id", ""),
        "state": resp.get("state", ""),
    }


@router.post("/callback", response_model=list[schemas.AccountOut])
def callback(body: CallbackIn, session: Session = Depends(get_db)):
    pending = session.get(db.AuthState, body.state) if body.state else None
    if pending is None:
        raise HTTPException(status_code=400, detail="Conexión no reconocida (state inválido). Empieza de nuevo desde Bancos.")
    created = pending.created_at if pending.created_at.tzinfo else pending.created_at.replace(tzinfo=timezone.utc)
    session.delete(pending)  # un solo uso
    session.commit()
    if datetime.now(timezone.utc) - created > STATE_TTL:
        raise HTTPException(status_code=400, detail="La conexión ha caducado. Empieza de nuevo desde Bancos.")
    try:
        accounts = eb.register_session_accounts(session, body.code)
    except eb.EnableBankingError as e:
        raise HTTPException(status_code=502, detail=str(e))
    # Primera descarga ya mismo: justo después de autorizar el banco da todo el historial.
    # Si falla, la conexión sigue hecha y se reintenta en la próxima sincronización.
    for acc in accounts:
        try:
            eb.sync_account(session, acc)
        except eb.EnableBankingError:
            session.rollback()
    return accounts


@router.post("/sync")
def sync_all(session: Session = Depends(get_db)):
    from ..sync import sync_all as do_sync

    # Desde la app (deslizar para actualizar): no se vuelve a consultar al banco si se hizo hace
    # poco, para no gastar el cupo diario de consultas que permite cada banco.
    return do_sync(session, min_minutes=30)
