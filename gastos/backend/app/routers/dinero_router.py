"""Mi dinero (API-015, API-016): dinero total, cuentas, evolución y previsión."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import database as db
from .. import dinero, schemas
from ..auth import require_auth
from ..deps import get_db

router = APIRouter(prefix="/api/dinero", tags=["dinero"], dependencies=[Depends(require_auth)])


@router.get("", response_model=schemas.DineroOut)
def get_dinero(session: Session = Depends(get_db)):
    return dinero.summary(session)


@router.patch("/cuentas/{account_id}", response_model=schemas.DineroOut)
def patch_cuenta(account_id: str, body: schemas.CuentaPatch, session: Session = Depends(get_db)):
    acc = session.get(db.Account, account_id)
    if acc is None:
        raise HTTPException(status_code=404, detail="Cuenta no encontrada")
    sent = body.model_fields_set
    if "alias" in sent:
        acc.alias = (body.alias or "").strip()
    if "incluida" in sent and body.incluida is not None:
        acc.include_in_total = body.incluida
    if "saldo_referencia" in sent:
        if body.saldo_referencia is None:  # borrar el saldo de referencia
            acc.manual_balance, acc.manual_balance_at = None, None
        else:
            day = body.fecha_referencia or date.today()
            if day > date.today():
                raise HTTPException(status_code=422, detail="La fecha del saldo no puede ser futura")
            acc.manual_balance, acc.manual_balance_at = round(body.saldo_referencia, 2), day
    session.commit()
    return dinero.summary(session)
