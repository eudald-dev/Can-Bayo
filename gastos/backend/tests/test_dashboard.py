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


def test_split_sin_traspasos_y_con_devoluciones_compensadas():
    from types import SimpleNamespace as NS

    from app.routers.dashboard import split

    sup = NS(id=1, name="Supermercado", emoji="🛒", color="#0f0", kind="gasto")
    juego = NS(id=2, name="Apuestas", emoji="🎰", color="#f00", kind="gasto")
    nomina = NS(id=3, name="Nómina", emoji="💰", color="#0f0", kind="ingreso")
    trasp = NS(id=4, name="Traspasos", emoji="🔄", color="#999", kind="traspaso")
    txns = [
        NS(amount=-50.0, category=sup), NS(amount=10.0, category=sup),      # devolución
        NS(amount=-100.0, category=juego), NS(amount=30.0, category=juego),  # premio
        NS(amount=2000.0, category=nomina),
        NS(amount=-300.0, category=trasp), NS(amount=300.0, category=trasp),
        NS(amount=-7.0, category=None), NS(amount=5.0, category=None),
    ]
    gastos, ingresos = split(txns)
    g = {b["category_name"]: b["total"] for b in gastos}
    i = {b["category_name"]: b["total"] for b in ingresos}
    assert g == {"Apuestas": 70.0, "Supermercado": 40.0, "Sin clasificar": 7.0}
    assert i == {"Nómina": 2000.0, "Sin clasificar": 5.0}
    assert list(g) == ["Apuestas", "Supermercado", "Sin clasificar"]  # de mayor a menor
