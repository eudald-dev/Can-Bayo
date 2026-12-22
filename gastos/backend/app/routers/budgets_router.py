from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import budgets, push
from .. import database as db
from .. import schemas
from ..auth import require_auth
from ..deps import get_db

router = APIRouter(prefix="/api", tags=["presupuestos"], dependencies=[Depends(require_auth)])


# ---------------------------------------------------------------------------
# Presupuestos
# ---------------------------------------------------------------------------
@router.get("/budgets", response_model=schemas.BudgetsOut)
def get_budgets(mes: str | None = None, session: Session = Depends(get_db)):
    if mes is not None and (len(mes) != 7 or mes[4] != "-"):
        raise HTTPException(status_code=422, detail="El mes va como AAAA-MM")
    return budgets.status(session, mes)


@router.put("/budgets/base", response_model=schemas.BudgetsOut)
def set_base(body: schemas.BudgetBaseIn, session: Session = Depends(get_db)):
    """Ingresos mensuales sobre los que se calculan los límites en %. 0 = la media automática."""
    budgets.set_setting(session, budgets.BASE_KEY, str(round(body.valor, 2)))
    budgets.acknowledge(session)  # cambian todos los límites en %: lo ya superado no avisa
    return budgets.status(session)


@router.put("/budgets/{category_id}", response_model=schemas.BudgetsOut)
def set_budget(category_id: int, body: schemas.BudgetIn, session: Session = Depends(get_db)):
    c = session.get(db.Category, category_id)
    if c is None:
        raise HTTPException(status_code=404, detail="Categoría no encontrada")
    if c.kind != "gasto":
        raise HTTPException(status_code=400, detail="Solo las categorías de gasto llevan límite")
    if body.modo == "pct" and body.valor > 100:
        raise HTTPException(status_code=422, detail="Un porcentaje va de 0 a 100")
    c.budget_mode = body.modo if body.valor > 0 else ""
    c.budget_value = body.valor if body.modo else 0.0
    session.commit()
    budgets.acknowledge(session, [c.id])
    return budgets.status(session)


# ---------------------------------------------------------------------------
# Avisos (Web Push)
# ---------------------------------------------------------------------------
@router.get("/push/clave")
def push_key(session: Session = Depends(get_db)):
    return {"clave": push.public_key(), "dispositivos": session.query(db.PushSubscription).count()}


@router.post("/push/suscribir")
def push_subscribe(body: schemas.PushSubIn, session: Session = Depends(get_db)):
    # Solo direcciones https de un servicio de push (evita que se use para llamar a otra cosa).
    if not body.endpoint.startswith("https://"):
        raise HTTPException(status_code=422, detail="La suscripción no es válida")
    sub = session.query(db.PushSubscription).filter_by(endpoint=body.endpoint).first()
    if sub is None:
        sub = db.PushSubscription(endpoint=body.endpoint, p256dh=body.keys.p256dh, auth=body.keys.auth)
        session.add(sub)
    else:
        sub.p256dh, sub.auth = body.keys.p256dh, body.keys.auth
    session.commit()
    return {"ok": True}


@router.post("/push/baja")
def push_unsubscribe(body: schemas.PushOffIn, session: Session = Depends(get_db)):
    session.query(db.PushSubscription).filter_by(endpoint=body.endpoint).delete()
    session.commit()
    return {"ok": True}


@router.post("/push/prueba")
def push_test(session: Session = Depends(get_db)):
    """Aviso de prueba: llega a los dispositivos y queda también en el centro de avisos."""
    from datetime import datetime, timezone

    from .. import avisos

    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")
    n = avisos.notify(session, "prueba", f"prueba:{stamp}", "Aviso de prueba",
                      "Así te llegarán los avisos. También los ves en la campana de la app.", "/avisos", tag="prueba")
    return {"enviados": n.pushed if n else 0}
