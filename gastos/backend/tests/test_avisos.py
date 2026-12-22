"""Avisos útiles (RF-029, RN-013, HU-020): una vez por hecho, con preferencias y siempre en el
centro de avisos aunque no haya dispositivos. Datos inventados (RN-008)."""

import os
import sys
from datetime import date, datetime, timedelta, timezone

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import avisos, budgets, push
from app import categorization as cat
from app import database as db

NOW = datetime(2026, 12, 20, 17, 0, tzinfo=timezone.utc)  # domingo
HOY = NOW.date()


@pytest.fixture
def s(monkeypatch):
    sent = []
    monkeypatch.setattr(push, "send_all", lambda session, m: sent.append(m) or 0)  # sin dispositivos
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    db.Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    cat.seed_categories_and_rules(session)
    session.add(db.Requisition(id="r", reference="eb:r", institution_id="Banco Ejemplo (ES)",
                               expires_at=NOW + timedelta(days=60)))
    session.add(db.Account(id="a", requisition_id="r", institution_name="Banco Ejemplo", balance=500.0, balance_at=NOW))
    session.commit()
    session.sent = sent
    return session


def cid(s, name):
    return s.query(db.Category).filter_by(name=name).one().id


def mov(s, ext, amount, category=None, day=HOY, cp="TIENDA EJEMPLO", desc="COMPRA"):
    s.add(db.Transaction(account_id="a", external_id=ext, booking_date=day, amount=amount, amount_eur=amount,
                         description=desc, counterparty=cp, category_id=cid(s, category) if category else None,
                         status="auto" if category else "pendiente"))
    s.commit()


def kinds(s):
    return [n.kind for n in s.query(db.Notification).order_by(db.Notification.id)]


def test_dinero_bajo_avisa_una_vez_por_cruce(s):
    prefs = avisos.preferences(s)
    acc = s.get(db.Account, "a")
    acc.balance = 40.0
    s.commit()
    assert avisos.check_low_balance(s, prefs, NOW) == ["saldo_bajo"]
    n = s.query(db.Notification).one()
    assert (n.title, n.body, n.url, n.read_at) == ("Te quedan 40,00 €", "En Ejemplo", "/dinero", None)
    assert avisos.check_low_balance(s, prefs, NOW + timedelta(hours=12)) == []  # sigue por debajo: nada
    acc.balance = 60.0
    s.commit()
    assert avisos.check_low_balance(s, prefs, NOW + timedelta(days=1)) == []  # vuelve a superar el umbral
    acc.balance = 30.0
    s.commit()
    assert avisos.check_low_balance(s, prefs, NOW + timedelta(days=2)) == ["saldo_bajo"]  # nuevo cruce
    assert kinds(s) == ["saldo_bajo", "saldo_bajo"]


def test_movimientos_nuevos_gasto_grande_y_nomina(s):
    prefs = avisos.preferences(s)
    mov(s, "viejo", -900.0, "Casa y facturas")
    assert avisos.check_new_movements(s, prefs, HOY) == []  # primera revisión: solo marca lo que hay
    mov(s, "g1", -150.0, "Supermercado")
    mov(s, "t1", -500.0, "Entre mis cuentas", cp="TRASPASO")  # un traspaso no es un gasto
    mov(s, "p1", -12.0)
    mov(s, "p2", -8.0, cp="OTRA TIENDA")
    mov(s, "n1", 2100.0, "Nómina / Ingresos", cp="EMPRESA EJEMPLO", desc="NOMINA")
    mov(s, "antiguo", -400.0, "Supermercado", day=HOY - timedelta(days=30))  # fuera de la última semana
    sent = avisos.check_new_movements(s, prefs, HOY)
    assert sorted(sent) == ["gasto_grande", "nomina", "nuevos"]
    by = {n.kind: n for n in s.query(db.Notification)}
    assert by["gasto_grande"].title == "Gasto de 150,00 € en Tienda Ejemplo"
    assert by["gasto_grande"].body == "Ejemplo · Supermercado"
    assert by["nuevos"].title == "5 movimientos nuevos · 2 por clasificar"
    assert by["nomina"].title == "Nómina recibida: +2.100,00 €"
    assert avisos.check_new_movements(s, prefs, HOY) == []  # nada nuevo desde la última revisión
    # El mismo cargo, confirmado por el banco al día siguiente con otro id: no se repite
    mov(s, "g1-confirmado", -150.0, "Supermercado", day=HOY + timedelta(days=1))
    assert avisos.check_new_movements(s, prefs, HOY + timedelta(days=1)) == []
    assert len(s.sent) == 3  # un push por aviso (aquí sin dispositivos, pero se intenta)


def test_un_tipo_desactivado_no_avisa(s):
    avisos.set_preferences(s, {"gasto_grande": {"activo": False}, "nuevos": {"activo": False}})
    prefs = avisos.preferences(s)
    avisos.check_new_movements(s, prefs, HOY)
    mov(s, "g1", -150.0)
    assert avisos.check_new_movements(s, prefs, HOY) == []
    assert kinds(s) == []


def test_el_centro_guarda_los_avisos_aunque_no_haya_dispositivos(s):
    n = avisos.notify(s, "nuevos", "nuevos:1", "3 movimientos nuevos · 1 por clasificar", "", "/pendientes")
    assert n is not None and n.pushed == 0
    assert avisos.notify(s, "nuevos", "nuevos:1", "otra vez", "", "/") is None  # mismo hecho
    lst = avisos.listing(s)
    assert lst["no_leidos"] == 1 and lst["avisos"][0].title.startswith("3 movimientos")
    assert avisos.mark_read(s) == 1 and avisos.listing(s)["no_leidos"] == 0


def test_el_centro_guarda_los_ultimos_200(s, monkeypatch):
    monkeypatch.setattr(avisos, "KEEP", 5)
    for i in range(8):
        avisos.notify(s, "prueba", f"prueba:{i}", f"Aviso {i}")
    assert [n.title for n in avisos.listing(s)["avisos"]] == [f"Aviso {i}" for i in range(7, 2, -1)]


def test_permiso_que_caduca_a_7_dias_y_el_ultimo_dia(s):
    prefs = avisos.preferences(s)
    req = s.get(db.Requisition, "r")
    req.expires_at = NOW + timedelta(days=5, hours=2)
    s.commit()
    assert avisos.check_permissions(s, prefs, NOW) == ["permiso"]
    assert avisos.check_permissions(s, prefs, NOW + timedelta(days=1)) == []  # ya avisado
    assert avisos.check_permissions(s, prefs, NOW + timedelta(days=4)) == ["permiso"]  # caduca el día siguiente
    titles = [n.title for n in s.query(db.Notification).order_by(db.Notification.id)]
    assert titles == ["El permiso de Banco Ejemplo caduca en 5 días", "El permiso de Banco Ejemplo caduca mañana"]


def test_resumen_semanal_los_domingos(s):
    prefs = avisos.preferences(s)
    for w in range(1, 4):  # tres semanas anteriores de 100 € cada una
        mov(s, f"w{w}", -100.0, "Supermercado", day=HOY - timedelta(weeks=w, days=2))
    mov(s, "esta", -60.0, "Restaurantes y bares", day=HOY - timedelta(days=1))
    assert avisos.check_weekly_summary(s, prefs, HOY + timedelta(days=1)) == []  # lunes: nada
    assert avisos.check_weekly_summary(s, prefs, HOY) == ["resumen_semanal"]
    n = s.query(db.Notification).one()
    assert n.title == "Tu semana: 60,00 €"
    assert n.body == "40,00 € menos que una semana normal · Lo que más: Restaurantes y bares 60,00 €"
    assert avisos.check_weekly_summary(s, prefs, HOY) == []  # una vez por semana


def test_los_limites_quedan_en_el_centro_y_respetan_su_preferencia(s):
    sup = s.get(db.Category, cid(s, "Supermercado"))
    sup.budget_mode, sup.budget_value = "eur", 100.0
    s.commit()
    mov(s, "a", -120.0, "Supermercado", day=date(2026, 12, 2))
    assert len(budgets.check_and_notify(s, today=HOY)) == 1
    n = s.query(db.Notification).one()
    assert (n.kind, n.url) == ("presupuesto", f"/categoria/{sup.id}") and n.title.startswith("Te has pasado")
    # Desactivado: el límite queda avisado (no se repetirá), pero sin aviso
    avisos.set_preferences(s, {"presupuesto": {"activo": False}})
    rest = s.get(db.Category, cid(s, "Restaurantes y bares"))
    rest.budget_mode, rest.budget_value = "eur", 10.0
    s.commit()
    mov(s, "b", -20.0, "Restaurantes y bares", day=date(2026, 12, 3))
    assert budgets.check_and_notify(s, today=HOY) == []
    assert kinds(s) == ["presupuesto"]


def test_run_hace_todas_las_revisiones_y_no_se_rompe(s, monkeypatch):
    s.get(db.Account, "a").balance = 10.0
    s.commit()
    monkeypatch.setattr(avisos, "check_permissions", lambda *a: 1 / 0)  # una revisión que falla
    assert avisos.run(s, tarde=True, now=NOW) == ["saldo_bajo"]


def test_preferencias_validadas():
    s = sessionmaker(bind=_engine())()
    with pytest.raises(ValueError):
        avisos.set_preferences(s, {"inventado": {"activo": True}})
    with pytest.raises(ValueError):
        avisos.set_preferences(s, {"saldo_bajo": {"umbral": -1}})
    p = avisos.set_preferences(s, {"saldo_bajo": {"umbral": 25}})
    assert p["saldo_bajo"] == {"activo": True, "umbral": 25.0} and p["gasto_grande"]["umbral"] == 100.0


def _engine():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    db.Base.metadata.create_all(engine)
    return engine


def test_api_avisos_y_cron_de_la_tarde(monkeypatch):
    from app.config import get_settings
    from app.main import app

    settings = get_settings()
    monkeypatch.setattr(settings, "app_password", "")
    monkeypatch.setattr(push, "send_all", lambda session, m: 0)
    with TestClient(app) as c:
        with db.SessionLocal() as session:
            avisos.notify(session, "prueba", "prueba:api", "Aviso de prueba")
        r = c.get("/api/avisos")
        assert r.status_code == 200 and r.json()["no_leidos"] >= 1
        assert r.json()["avisos"][0]["title"] == "Aviso de prueba"
        assert c.post("/api/avisos/leidos", json={}).json() == {"no_leidos": 0}
        assert c.get("/api/avisos?limit=500").status_code == 422
        p = c.put("/api/avisos/preferencias", json={"gasto_grande": {"umbral": 150}})
        assert p.status_code == 200 and p.json()["gasto_grande"] == {"activo": True, "umbral": 150.0}
        assert c.get("/api/avisos/preferencias").json()["gasto_grande"]["umbral"] == 150.0
        assert c.put("/api/avisos/preferencias", json={"inventado": {"activo": True}}).status_code == 422
        assert c.put("/api/avisos/preferencias", json={"saldo_bajo": {"umbral": -5}}).status_code == 422
        # El cron de la tarde exige el secreto (y sin secreto configurado no existe)
        monkeypatch.setattr(settings, "cron_secret", "")
        assert c.get("/api/cron/tarde").status_code == 404
        monkeypatch.setattr(settings, "cron_secret", "secreto-de-prueba")
        assert c.get("/api/cron/tarde").status_code == 401
        assert c.get("/api/cron/tarde", headers={"Authorization": "Bearer otro"}).status_code == 401
        r = c.get("/api/cron/tarde", headers={"Authorization": "Bearer secreto-de-prueba"})
        assert r.status_code == 200 and r.json()["ok"] is True and "avisos" in r.json()
