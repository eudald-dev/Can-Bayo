"""Mi dinero (RF-027, RN-011, HU-018): total unificado, saldo de referencia, evolución y previsión."""

import os
import sys
from datetime import date, datetime, timedelta, timezone

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import categorization as cat
from app import database as db
from app import dinero, fx

HOY = date(2026, 12, 22)
AHORA = datetime(2026, 12, 22, 15, 0, tzinfo=timezone.utc)


def make_session():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    db.Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine)()
    cat.seed_categories_and_rules(s)
    s.add(db.Requisition(id="sab", reference="eb:sab", institution_id="Sabadell", institution_name="Banco de Sabadell"))
    s.add(db.Requisition(id="rev", reference="eb:rev", institution_id="Revolut", institution_name="Revolut"))
    s.add(db.Requisition(id="manual-import", reference="manual-import", institution_id="CSV"))
    s.commit()
    return s


def bank_account(s, id_, req, balance, currency="EUR", name="Cuenta"):
    a = db.Account(id=id_, requisition_id=req, institution_name=s.get(db.Requisition, req).institution_name,
                   currency=currency, balance=balance, balance_at=AHORA, last_synced_at=AHORA, name=name)
    s.add(a)
    s.commit()
    return a


def add(s, ext, acc, d, amount, cat_name=None, currency="EUR"):
    cid = s.query(db.Category).filter_by(name=cat_name).one().id if cat_name else None
    s.add(db.Transaction(account_id=acc, external_id=ext, booking_date=d, amount=amount, currency=currency,
                         description="x", category_id=cid, status="auto" if cid else "pendiente"))
    s.commit()


def test_tu_dinero_suma_sabadell_y_revolut():
    """HU-018 CA-1: Sabadell 120,50 € + Revolut 35,25 € = 155,75 € (el bolsillo en florines, a 0)."""
    s = make_session()
    bank_account(s, "s1", "sab", 120.50)
    bank_account(s, "r-eur", "rev", 35.25)
    bank_account(s, "r-huf", "rev", 0.0, currency="HUF")
    r = dinero.summary(s, today=HOY)
    assert r["total"] == 155.75
    nombres = {c["id"]: c["nombre"] for c in r["cuentas"]}
    assert nombres == {"s1": "Sabadell", "r-eur": "Revolut", "r-huf": "Revolut · HUF"}
    assert all(c["fuente"] == "banco" and c["fecha"].startswith("2026-12-22T15:00") for c in r["cuentas"])
    assert r["actualizado"].startswith("2026-12-22T15:00")


def test_bolsillo_en_otra_moneda_cuenta_en_euros():
    """HU-018 CA-2 (RN-010)."""
    s = make_session()
    fx.store_rates(s, "HUF", {HOY: 385.82})
    bank_account(s, "r-huf", "rev", 3858.2, currency="HUF")
    r = dinero.summary(s, today=HOY)
    huf = r["cuentas"][0]
    assert (huf["saldo"], huf["saldo_moneda"], huf["moneda"]) == (10.0, 3858.2, "HUF")
    assert r["total"] == 10.0


def test_saldo_de_referencia_mas_movimientos_posteriores():
    """HU-018 CA-3: 100 € el día 10 y un gasto de 20 € el día 12 → 80 €. Lo del día 10 ya estaba."""
    s = make_session()
    s.add(db.Account(id="csv", requisition_id="manual-import", institution_name="Revolut",
                     manual_balance=100.0, manual_balance_at=date(2026, 12, 10)))
    s.commit()
    add(s, "a", "csv", date(2026, 12, 10), -5.0)  # incluido en el saldo de referencia
    add(s, "b", "csv", date(2026, 12, 12), -20.0)
    c = dinero.summary(s, today=HOY)["cuentas"][0]
    assert (c["fuente"], c["saldo"], c["fecha"]) == ("manual", 80.0, "2026-12-10")


def test_sin_saldo_y_cuenta_excluida_no_suman():
    s = make_session()
    bank_account(s, "s1", "sab", 50.0)
    vieja = bank_account(s, "s2", "sab", 999.0)
    vieja.include_in_total = False
    s.add(db.Account(id="csv", requisition_id="manual-import"))  # sin conexión ni saldo escrito
    s.commit()
    r = dinero.summary(s, today=HOY)
    assert r["total"] == 50.0
    assert {c["id"]: c["fuente"] for c in r["cuentas"]}["csv"] == "sin_saldo"


def test_la_evolucion_se_reconstruye_hacia_atras():
    s = make_session()
    bank_account(s, "s1", "sab", 100.0)
    add(s, "hoy", "s1", HOY, -30.0)  # hoy: 100 € al final del día; ayer, 130 €
    add(s, "nomina", "s1", HOY - timedelta(days=5), 2000.0, "Nómina / Ingresos")
    h = {d["dia"]: d["total"] for d in dinero.summary(s, today=HOY)["historia"]}
    assert h["2026-12-22"] == 100.0
    assert h["2026-12-21"] == 130.0
    assert h["2026-12-17"] == 130.0  # la nómina entró el 17: al final del 17 ya estaba
    assert h["2026-12-16"] == -1870.0
    assert len(h) == 366


def test_prevision_a_fin_de_mes_con_la_nomina():
    s = make_session()
    bank_account(s, "s1", "sab", 500.0)
    # Tres meses completos anteriores: nómina el día 26 y 300 € de gasto repartidos
    for m, (y, mm) in enumerate([(2026, 9), (2026, 10), (2026, 11)]):
        add(s, f"n{m}", "s1", date(y, mm, 26), 2140.0, "Nómina / Ingresos")
        add(s, f"g{m}a", "s1", date(y, mm, 5), -100.0, "Supermercado")
        add(s, f"g{m}b", "s1", date(y, mm, 25), -200.0, "Supermercado")
    add(s, "dic", "s1", date(2026, 12, 5), -100.0, "Supermercado")
    p = dinero.summary(s, today=HOY)["prevision"]
    assert p["gasto_restante"] == 200.0  # un mes normal aún gasta 200 € después del día 22
    assert (p["ingresos_esperados"], p["dia_nomina"], p["nomina_recibida"]) == (2140.0, 26, False)
    assert p["fin_mes"] == 300.0 and p["con_nomina"] == 2440.0


def test_api_mi_dinero_y_saldo_de_referencia(monkeypatch):
    from app.config import get_settings
    from app.main import app

    monkeypatch.setattr(get_settings(), "app_password", "")
    with TestClient(app) as c:
        with db.SessionLocal() as s:
            if not s.get(db.Requisition, "manual-import"):
                s.add(db.Requisition(id="manual-import", reference="manual-import", institution_id="CSV"))
            s.merge(db.Account(id="api-csv", requisition_id="manual-import", institution_name="Revolut"))
            s.commit()
        r = c.patch("/api/dinero/cuentas/api-csv", json={"alias": "Revolut", "saldo_referencia": 35.25,
                                                         "fecha_referencia": "2026-12-01"})
        assert r.status_code == 200
        cuenta = next(x for x in r.json()["cuentas"] if x["id"] == "api-csv")
        assert (cuenta["nombre"], cuenta["fuente"], cuenta["saldo_referencia"]) == ("Revolut", "manual", 35.25)
        futura = (date.today() + timedelta(days=3)).isoformat()
        assert c.patch("/api/dinero/cuentas/api-csv", json={"saldo_referencia": 1, "fecha_referencia": futura}).status_code == 422
        assert c.patch("/api/dinero/cuentas/no-existe", json={"alias": "x"}).status_code == 404
        borrado = c.patch("/api/dinero/cuentas/api-csv", json={"saldo_referencia": None}).json()
        assert next(x for x in borrado["cuentas"] if x["id"] == "api-csv")["fuente"] == "sin_saldo"
        assert c.get("/api/dinero").status_code == 200
