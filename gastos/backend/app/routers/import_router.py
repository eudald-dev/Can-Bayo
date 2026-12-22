import hashlib

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from .. import budgets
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


def _external_id(source: str, row: csv_import.ParsedRow, occurrence: int = 0) -> str:
    base = f"{source}|{row.booking_date}|{row.amount}|{row.description}"
    if occurrence:
        base += f"|#{occurrence}"
    return "csv:" + hashlib.sha1(base.encode("utf-8")).hexdigest()[:20]


def external_ids(source: str, rows: list[csv_import.ParsedRow]) -> list[str]:
    """Un identificador estable por fila. Dos movimientos idénticos en el mismo extracto
    (dos cafés de 1,50 € el mismo día) son reales y distintos: el segundo lleva su número
    de aparición. La primera aparición conserva el identificador de siempre, así que volver
    a importar el mismo archivo (o uno que se solape) sigue detectando los duplicados."""
    seen: dict[tuple, int] = {}
    ids = []
    for row in rows:
        key = (row.booking_date, row.amount, row.description)
        n = seen.get(key, 0)
        seen[key] = n + 1
        ids.append(_external_id(source, row, n))
    return ids


@router.post("/csv")
async def import_csv(
    source: str = Form(..., description="Nombre de la cuenta, p. ej. 'Sabadell' o 'Revolut'"),
    file: UploadFile = File(...),
    session: Session = Depends(get_db),
):
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="El archivo está vacío.")

    result = csv_import.parse_file(content, file.filename or "")
    if result.errors:
        raise HTTPException(status_code=422, detail=" ".join(result.errors))

    account = _ensure_account(session, source)

    ids = external_ids(source, result.rows)
    # Una sola consulta para saber cuáles ya estaban (en vez de una por fila).
    existing = {
        e for (e,) in session.query(db.Transaction.external_id)
        .filter(db.Transaction.account_id == account.id, db.Transaction.external_id.in_(ids))
    } | db.deleted_ids(session, account.id)

    importados = 0
    duplicados = 0
    pendientes = 0
    inicio = db.data_start(session)
    ctx = cat.classification_context(session)  # reglas leídas una vez por extracto
    for row, ext_id in zip(result.rows, ids):
        if inicio and row.booking_date and row.booking_date < inicio:
            continue
        if ext_id in existing:
            duplicados += 1
            continue
        existing.add(ext_id)
        category_id = cat.classify(session, row.description, row.counterparty, row.amount, ctx=ctx)
        status = "pendiente" if category_id is None else "auto"
        if category_id is None:
            pendientes += 1
        session.add(
            db.Transaction(
                account_id=account.id, external_id=ext_id, booking_date=row.booking_date,
                value_date=row.booking_date, amount=row.amount, currency="EUR", amount_eur=row.amount,
                description=row.description, counterparty=row.counterparty,
                bank_status="booked", category_id=category_id, status=status,
            )
        )
        importados += 1

    session.commit()
    if importados:
        budgets.check_in_background()  # ¿te has pasado de algún límite?
    return {
        "fuente": source,
        "total_filas": result.total_lines,
        "importados": importados,
        "duplicados": duplicados,
        "pendientes": pendientes,
    }
