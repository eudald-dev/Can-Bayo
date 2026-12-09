"""Tests de la evolución mensual y del uso de categorías."""

import os
import sys
from datetime import date

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient

from app import database as db
from app.main import app


def _seed(session):
    session.merge(db.Requisition(id="t-req", reference="t", institution_id="x"))
    session.merge(db.Account(id="t-acc", requisition_id="t-req"))
    sup = session.query(db.Category).filter_by(name="Supermercado").first()
    today = date.today()
    prev = date(today.year - (today.month == 1), (today.month - 2) % 12 + 1, 15)
    rows = [("m1", today, -40.0, sup.id), ("m2", today, -10.0, sup.id), ("m3", today, 1000.0, None),
            ("m4", prev, -25.5, None)]
    for ext, d, amount, cid in rows:
        if not session.query(db.Transaction).filter_by(account_id="t-acc", external_id=ext).first():
            session.add(db.Transaction(account_id="t-acc", external_id=ext, booking_date=d,
                                       amount=amount, category_id=cid, status="auto" if cid else "pendiente"))
    session.commit()
    return sup.id


def test_mensual_y_uso_de_categorias(monkeypatch):
    from app.config import get_settings
    monkeypatch.setattr(get_settings(), "app_password", "")
    with TestClient(app) as c:
        with db.SessionLocal() as s:
            sup_id = _seed(s)
        meses = c.get("/api/dashboard/mensual?meses=3").json()
        assert len(meses) == 3
        hoy = date.today().strftime("%Y-%m")
        assert meses[-1]["mes"] == hoy  # el último es el mes actual
        assert meses[-1]["gastos"] >= 50.0 and meses[-1]["ingresos"] >= 1000.0
        assert meses[-2]["gastos"] >= 25.5  # mes anterior
        uso = {x["id"]: x["uso"] for x in c.get("/api/categories").json()}
        assert uso[sup_id] >= 2
