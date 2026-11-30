import hashlib

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from .. import categorization as cat
from .. import csv_import
from .. import database as db
from ..auth import require_auth
from ..deps import get_db

router = APIRouter(prefix="/api/import", tags=["import"], dependencies=[Depends(require_auth)])

MANUAL_REQ_ID = "manual-import"


def _ensure_account(session: Session, source: str) -> db.Account:
    """Crea (o reutiliza) una cuenta manual para una fuente de CSV."""
    if session.get(db.Requisition, MANUAL_REQ_ID) is None:
        session.add(
            db.Requisition(
                id=MANUAL_REQ_ID, reference="manual", institution_id="manual",
                institution_name="Importación manual", status="manual",
            )
        )
        session.flush()

    acc_id = f"csv:{csv_import._norm(source) or 'cuenta'}"
    account = session.get(db.Account, acc_id)
    if account is None:
        account = db.Account(
            id=acc_id, requisition_id=MANUAL_REQ_ID, name=source or "Cuenta (CSV)",
            institution_name=source or "CSV", currency="EUR",
        )
        session.add(account)
        session.flush()
    return account


def _external_id(source: str, row: csv_import.ParsedRow) -> str:
    base = f"{source}|{row.booking_date}|{row.amount}|{row.description}"
    return "csv:" + hashlib.sha1(base.encode("utf-8")).hexdigest()[:20]


@router.post("/csv")
async def import_csv(
    source: str = Form(..., description="Nombre de la cuenta, p. ej. 'Sabadell' o 'Revolut'"),
    file: UploadFile = File(...),
    session: Session = Depends(get_db),
):
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="El archivo está vacío.")

    result = csv_import.parse_csv(content)
    if result.errors:
        raise HTTPException(status_code=422, detail=" ".join(result.errors))

    account = _ensure_account(session, source)

    importados = 0
    duplicados = 0
    pendientes = 0
    for row in result.rows:
        ext_id = _external_id(source, row)
        if session.query(db.Transaction).filter_by(account_id=account.id, external_id=ext_id).first():
            duplicados += 1
            continue
        category_id = cat.classify(session, row.description, row.counterparty)
        status = "pendiente" if category_id is None else "auto"
        if category_id is None:
            pendientes += 1
        session.add(
            db.Transaction(
                account_id=account.id, external_id=ext_id, booking_date=row.booking_date,
                value_date=row.booking_date, amount=row.amount, currency="EUR",
                description=row.description, counterparty=row.counterparty,
                bank_status="booked", category_id=category_id, status=status,
            )
        )
        importados += 1

    session.commit()
    return {
        "fuente": source,
        "total_filas": result.total_lines,
        "importados": importados,
        "duplicados": duplicados,
        "pendientes": pendientes,
    }
