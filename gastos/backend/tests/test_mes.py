"""Informe visual del mes (API-017, RF-028). Datos inventados (RN-008)."""

import os
import sys
from datetime import date

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import categorization as cat
from app import database as db
from app import stats


def make_session():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    db.Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine)()
    cat.seed_categories_and_rules(s)
    s.add(db.Requisition(id="r", reference="eb:r", institution_id="Banco"))
    s.add(db.Account(id="a", requisition_id="r"))
    s.commit()
    return s


def cid(s, name):
    return s.query(db.Category).filter_by(name=name).one().id


def datos(s):
    sup, rest = cid(s, "Supermercado"), cid(s, "Restaurantes y bares")
    filas = [
        # Abril y mayo: los meses con gasto que forman el «mes normal» (marzo, vacío, no cuenta)
        (date(2026, 4, 5), -100.0, sup), (date(2026, 4, 20), -40.0, rest),
        (date(2026, 5, 3), -60.0, sup), (date(2026, 5, 4), 10.0, sup), (date(2026, 5, 25), -80.0, rest),
        # Junio, el mes del informe
        (date(2026, 6, 2), -30.0, sup),
        (date(2026, 6, 3), -100.0, cid(s, "Entre mis cuentas")), (date(2026, 6, 3), 100.0, cid(s, "Entre mis cuentas")),
        (date(2026, 6, 8), -20.0, rest), (date(2026, 6, 8), -5.0, None),  # pendiente: cuenta por su signo
        (date(2026, 6, 15), -45.5, sup), (date(2026, 6, 20), 10.0, sup),  # devolución
        (date(2026, 6, 26), 2000.0, cid(s, "Nómina / Ingresos")),
    ]
    for i, (d, amount, c) in enumerate(filas):
        s.add(db.Transaction(account_id="a", external_id=f"m{i}", booking_date=d, amount=amount, amount_eur=amount,
                             description=f"MOV {i}", category_id=c, status="auto" if c else "pendiente"))
    s.commit()
    return sup, rest


def test_informe_de_un_mes_cerrado():
    s = make_session()
    sup, rest = datos(s)
    r = stats.month_report(s, "2026-06", today=date(2026, 7, 4))
    assert (r["mes"], r["dias_mes"], r["hoy"], len(r["dias"])) == ("2026-06", 30, None, 30)
    dia = {d["dia"]: d for d in r["dias"]}
    assert (dia[2]["gasto"], dia[2]["movimientos"]) == (30.0, 1)
    assert (dia[3]["gasto"], dia[3]["movimientos"]) == (0.0, 2)  # un traspaso no es gasto
    assert dia[8]["gasto"] == 25.0 and dia[15]["gasto"] == 45.5
    assert dia[20]["gasto"] == -10.0  # la devolución baja la curva ese día
    assert dia[26]["ingreso"] == 2000.0
    assert round(sum(d["gasto"] for d in r["dias"]), 2) == r["acumulado"][-1] == 90.5
    assert len(r["acumulado"]) == 30
    # Mes anterior (mayo, 31 días) y mes normal (media de abril y mayo, alineada por día)
    assert len(r["acumulado_anterior"]) == 31 and r["acumulado_anterior"][-1] == 130.0
    assert r["meses_normal"] == 2 and len(r["acumulado_normal"]) == 30
    n = r["acumulado_normal"]
    assert (n[0], n[2], n[3], n[4], n[19], n[24], n[29]) == (0.0, 30.0, 25.0, 75.0, 95.0, 135.0, 135.0)
    # Categorías frente a su media (abril y mayo)
    got = {c["category_id"]: (c["total"], c["media"], c["diferencia"]) for c in r["categorias"]}
    assert got == {sup: (65.5, 75.0, -9.5), rest: (20.0, 60.0, -40.0)}


def test_en_el_mes_en_curso_la_curva_llega_hasta_hoy_y_la_media_es_a_ese_dia():
    s = make_session()
    sup, rest = datos(s)
    r = stats.month_report(s, "2026-06", today=date(2026, 6, 10))
    assert r["hoy"] == 10 and len(r["acumulado"]) == 10 and r["acumulado"][-1] == 55.0
    assert len(r["dias"]) == 30  # el calendario entero; los días que faltan, a cero
    media = {c["category_id"]: c["media"] for c in r["categorias"]}
    assert media == {sup: 75.0, rest: 0.0}  # hasta el día 10: abril 100 y mayo 50; restaurantes, nada aún


def test_sin_meses_anteriores_no_hay_mes_normal():
    s = make_session()
    s.add(db.Transaction(account_id="a", external_id="x", booking_date=date(2026, 6, 2), amount=-12.0,
                         amount_eur=-12.0, description="X", category_id=cid(s, "Supermercado"), status="auto"))
    s.commit()
    r = stats.month_report(s, "2026-06", today=date(2026, 6, 20))
    assert (r["acumulado_normal"], r["meses_normal"]) == ([], 0)
    assert r["categorias"][0]["media"] == 0.0 and r["categorias"][0]["diferencia"] == 12.0


def test_api_informe_del_mes(monkeypatch):
    from app.config import get_settings
    from app.main import app

    monkeypatch.setattr(get_settings(), "app_password", "")
    with TestClient(app) as c:
        hoy = date.today()
        r = c.get("/api/dashboard/mes")
        assert r.status_code == 200
        body = r.json()
        assert (body["mes"], body["hoy"]) == (stats.month_key(hoy), hoy.day)
        assert len(body["dias"]) == body["dias_mes"] and len(body["acumulado"]) == hoy.day
        assert c.get("/api/dashboard/mes?mes=2026-05").json()["hoy"] is None
        for malo in ("2026-13", "2026-1", "junio"):
            assert c.get(f"/api/dashboard/mes?mes={malo}").status_code == 422
