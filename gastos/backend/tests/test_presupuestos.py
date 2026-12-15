"""Presupuestos por categoría, avisos (Web Push) y las cuentas del Resumen."""

import json
import os
import sys
from datetime import date

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import budgets, push, stats
from app import categorization as cat
from app import database as db
from app.eur import eur

HOY = date(2026, 12, 9)


def make_session():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    db.Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine)()
    cat.seed_categories_and_rules(s)
    s.add(db.Requisition(id="r", reference="r", institution_id="x"))
    s.add(db.Account(id="a", requisition_id="r"))
    s.commit()
    return s


def add(s, ext, d, amount, cat_name=None, desc="COMPRA"):
    cid = s.query(db.Category).filter_by(name=cat_name).one().id if cat_name else None
    s.add(db.Transaction(account_id="a", external_id=ext, booking_date=d, amount=amount, description=desc,
                         category_id=cid, status="auto" if cid else "pendiente"))
    s.commit()


def category(s, name):
    return s.query(db.Category).filter_by(name=name).one()


# ---------------------------------------------------------------------------
# Fechas y comercios
# ---------------------------------------------------------------------------
def test_periodo_anterior():
    pw = stats.previous_window
    assert pw(date(2026, 12, 1), date(2026, 12, 9)) == (date(2026, 11, 1), date(2026, 11, 9))
    assert pw(date(2026, 11, 1), date(2026, 11, 30)) == (date(2026, 10, 1), date(2026, 10, 31))
    assert pw(date(2026, 1, 1), date(2026, 12, 9)) == (date(2025, 1, 1), date(2025, 12, 9))
    assert pw(date(2026, 10, 1), date(2026, 12, 9)) == (date(2026, 7, 1), date(2026, 9, 9))
    assert pw(date(2026, 3, 1), date(2026, 3, 31)) == (date(2026, 2, 1), date(2026, 2, 28))
    assert pw(date(2026, 12, 5), date(2026, 12, 9)) == (date(2026, 11, 30), date(2026, 12, 4))
    assert pw(None, None) is None


def test_comercios_agrupa_y_no_mezcla_bizum_con_comercios():
    s = make_session()
    add(s, "1", HOY, -4.0, "Restaurantes y bares", "COMPRA TARJ. 1234XXXXXXXX9999 CAFELUNA-GIRONA")
    add(s, "2", HOY, -6.0, "Restaurantes y bares", "COMPRA TARJ. 1234XXXXXXXX9999 CAFELUNA-LLEIDA")
    add(s, "3", HOY, 1.0, "Restaurantes y bares", "DEVOLUCION TAR.1234XXXXXXXX9999 03.06 CAFELUNA-GIRONA")
    add(s, "4", HOY, -30.0, None, "PAGO BIZUM ANA P G")
    top = stats.top_merchants(stats.transactions(s))
    assert [(m["nombre"], m["total"], m["count"]) for m in top] == [
        ("Bizum · Ana P G", 30.0, 1), ("Cafeluna", 9.0, 3)]
    assert top[0]["category_name"] == "Sin clasificar"


def test_formato_euros():
    assert eur(1234.5) == "1.234,50 €"
    assert eur(-3) == "−3,00 €"
    assert eur(23, sign=True) == "+23,00 €"


# ---------------------------------------------------------------------------
# Presupuestos
# ---------------------------------------------------------------------------
def test_limites_en_euros_y_en_porcentaje_de_ingresos():
    s = make_session()
    # Ingresos de los 3 meses completos anteriores: 2.000, 2.000 y 2.300 → media 2.100
    for i, (d, v) in enumerate([(date(2026, 9, 28), 2000), (date(2026, 10, 28), 2000), (date(2026, 11, 28), 2300)]):
        add(s, f"n{i}", d, v, "Nómina / Ingresos", "NOMINA")
    add(s, "sup-nov", date(2026, 11, 3), -300.0, "Supermercado")
    add(s, "r1", date(2026, 12, 2), -150.0, "Restaurantes y bares")
    add(s, "r2", date(2026, 12, 5), 10.0, "Restaurantes y bares")  # devolución: resta
    add(s, "s1", date(2026, 12, 4), -50.0, "Supermercado")
    rest, sup = category(s, "Restaurantes y bares"), category(s, "Supermercado")
    rest.budget_mode, rest.budget_value = "eur", 160.0
    sup.budget_mode, sup.budget_value = "pct", 10.0  # 10 % de 2.100 = 210 €
    s.commit()

    st = budgets.status(s, today=HOY)
    assert st["base"] == 2100.0 and st["base_auto"] == 2100.0 and st["base_fija"] == 0.0
    items = {i["name"]: i for i in st["items"]}
    r = items["Restaurantes y bares"]
    assert (r["limite"], r["gastado"], r["nivel"]) == (160.0, 140.0, "aviso")  # 87,5 %
    assert r["prevision"] == round(140 / 9 * 31, 2)
    su = items["Supermercado"]
    assert (su["limite"], su["gastado"], su["nivel"], su["media"]) == (210.0, 50.0, "ok", 100.0)
    assert st["items"][0]["name"] == "Restaurantes y bares"  # el más apurado, arriba
    assert items["Ocio y cultura"]["limite"] is None

    budgets.set_setting(s, budgets.BASE_KEY, "3000")  # base fija: 10 % = 300 €
    assert {i["name"]: i for i in budgets.status(s, today=HOY)["items"]}["Supermercado"]["limite"] == 300.0


def test_avisa_una_vez_por_umbral_y_solo_lo_mas_grave(monkeypatch):
    s = make_session()
    sent = []
    monkeypatch.setattr(push, "send_all", lambda session, m: sent.append(m) or 1)
    rest = category(s, "Restaurantes y bares")
    rest.budget_mode, rest.budget_value = "eur", 100.0
    s.commit()

    add(s, "a", date(2026, 12, 2), -50.0, "Restaurantes y bares")
    assert budgets.check_and_notify(s, today=HOY) == []  # 50 %: nada

    add(s, "b", date(2026, 12, 3), -35.0, "Restaurantes y bares")  # 85 %
    msgs = budgets.check_and_notify(s, today=HOY)
    assert len(msgs) == 1 and "85 %" in msgs[0]["notification"]["title"]
    assert "A este ritmo" in msgs[0]["notification"]["body"]
    assert msgs[0]["notification"]["data"]["onActionClick"]["default"]["url"] == f"/categoria/{rest.id}"
    assert budgets.check_and_notify(s, today=HOY) == []  # ya avisado

    add(s, "c", date(2026, 12, 4), -30.0, "Restaurantes y bares")  # 115 %
    msgs = budgets.check_and_notify(s, today=HOY)
    assert len(msgs) == 1 and msgs[0]["notification"]["title"].startswith("Te has pasado")
    assert "+15,00 €" in msgs[0]["notification"]["body"]
    assert len(sent) == 2


def test_cruzar_los_dos_umbrales_de_golpe_da_un_solo_aviso(monkeypatch):
    s = make_session()
    monkeypatch.setattr(push, "send_all", lambda session, m: 1)
    sup = category(s, "Supermercado")
    sup.budget_mode, sup.budget_value = "eur", 50.0
    s.commit()
    add(s, "a", date(2026, 12, 2), -80.0, "Supermercado")
    msgs = budgets.check_and_notify(s, today=HOY)
    assert len(msgs) == 1 and msgs[0]["notification"]["title"].startswith("Te has pasado")
    assert s.query(db.BudgetAlert).count() == 2  # los dos umbrales quedan avisados


def test_al_cambiar_un_limite_lo_ya_superado_no_avisa(monkeypatch):
    s = make_session()
    monkeypatch.setattr(push, "send_all", lambda session, m: 1)
    add(s, "a", date(2026, 12, 2), -90.0, "Supermercado")
    sup = category(s, "Supermercado")
    sup.budget_mode, sup.budget_value = "eur", 100.0
    s.commit()
    budgets.acknowledge(s, [sup.id], today=HOY)  # al 90 %: ya lo sabes, lo estás viendo
    assert budgets.check_and_notify(s, today=HOY) == []
    add(s, "b", date(2026, 12, 3), -20.0, "Supermercado")  # ahora sí cruza el 100 %
    assert len(budgets.check_and_notify(s, today=HOY)) == 1


# ---------------------------------------------------------------------------
# Web Push: cifrado (RFC 8291) y VAPID (RFC 8292)
# ---------------------------------------------------------------------------
def _decrypt(body: bytes, ua_key: ec.EllipticCurvePrivateKey, auth: bytes) -> bytes:
    """Lo que hace el navegador al recibir el aviso."""
    salt, rs, idlen = body[:16], int.from_bytes(body[16:20], "big"), body[20]
    as_public = body[21:21 + idlen]
    ua_public = ua_key.public_key().public_bytes(serialization.Encoding.X962,
                                                 serialization.PublicFormat.UncompressedPoint)
    shared = ua_key.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), as_public))
    ikm = push._hkdf(auth, shared, b"WebPush: info\x00" + ua_public + as_public, 32)
    cek = push._hkdf(salt, ikm, b"Content-Encoding: aes128gcm\x00", 16)
    nonce = push._hkdf(salt, ikm, b"Content-Encoding: nonce\x00", 12)
    assert rs == 4096
    plain = AESGCM(cek).decrypt(nonce, body[21 + idlen:], None)
    assert plain.endswith(b"\x02")
    return plain[:-1]


def test_el_aviso_va_cifrado_y_solo_lo_lee_el_navegador():
    ua_key = ec.generate_private_key(ec.SECP256R1())
    ua_public = ua_key.public_key().public_bytes(serialization.Encoding.X962,
                                                 serialization.PublicFormat.UncompressedPoint)
    auth = os.urandom(16)
    msg = push.notification("Te has pasado en 🍽️ Restaurantes", "Llevas 223,00 € de 200,00 €", "/categoria/2")
    body = push.encrypt(json.dumps(msg).encode(), push.b64url(ua_public), push.b64url(auth))
    assert b"Restaurantes" not in body and b"223" not in body
    assert json.loads(_decrypt(body, ua_key, auth)) == msg


def test_vapid_firma_con_la_clave_publicada():
    headers = push.vapid_headers("https://fcm.googleapis.com/fcm/send/abc123")
    token = headers["Authorization"].split("t=")[1].split(",")[0]
    k = headers["Authorization"].split("k=")[1]
    assert k == push.public_key()
    pub = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), push.b64url_decode(k))
    claims = jwt.decode(token, pub, algorithms=["ES256"], audience="https://fcm.googleapis.com")
    assert claims["sub"].startswith("mailto:")


# ---------------------------------------------------------------------------
# API
# ---------------------------------------------------------------------------
def test_api_presupuestos_y_avisos(monkeypatch):
    from app.config import get_settings
    from app.main import app

    monkeypatch.setattr(get_settings(), "app_password", "")
    with TestClient(app) as c:
        cats = {x["name"]: x["id"] for x in c.get("/api/categories").json()}
        sup = cats["Supermercado"]
        st = c.put(f"/api/budgets/{sup}", json={"modo": "eur", "valor": 250}).json()
        item = next(i for i in st["items"] if i["category_id"] == sup)
        assert (item["modo"], item["limite"]) == ("eur", 250.0)
        assert c.put(f"/api/budgets/{sup}", json={"modo": "pct", "valor": 120}).status_code == 422
        assert c.put(f"/api/budgets/{cats['Nómina / Ingresos']}", json={"modo": "eur", "valor": 5}).status_code == 400
        st = c.put(f"/api/budgets/{sup}", json={"modo": "", "valor": 0}).json()
        assert next(i for i in st["items"] if i["category_id"] == sup)["limite"] is None
        assert c.put("/api/budgets/base", json={"valor": 2500}).json()["base"] == 2500
        c.put("/api/budgets/base", json={"valor": 0})
        assert c.get("/api/budgets?mes=2026-1").status_code == 422

        assert len(push.b64url_decode(c.get("/api/push/clave").json()["clave"])) == 65
        sub = {"endpoint": "https://push.example/abc", "keys": {"p256dh": "x" * 87, "auth": "y" * 22}}
        assert c.post("/api/push/suscribir", json=sub).json() == {"ok": True}
        assert c.post("/api/push/suscribir", json={**sub, "endpoint": "http://127.0.0.1/x"}).status_code == 422
        assert c.get("/api/push/clave").json()["dispositivos"] == 1
        c.post("/api/push/baja", json={"endpoint": sub["endpoint"]})
        assert c.get("/api/push/clave").json()["dispositivos"] == 0

        d = c.get(f"/api/dashboard/categoria/{sup}").json()
        assert d["category"]["name"] == "Supermercado" and len(d["meses"]) == 12
        assert c.get("/api/dashboard/categoria/99999").status_code == 404
        r = c.post("/api/transactions/mover-comercio", json={"clave": "nadie-con-esto", "category_id": sup})
        assert r.status_code == 404
        assert c.post("/api/transactions/mover-comercio", json={"clave": "bizum:ana", "category_id": sup}).status_code == 400
        m = c.get("/api/dashboard/matriz?meses=12").json()
        assert len(m["meses"]) == 12 and len(m["totales"]) == 12
        dash = c.get("/api/dashboard?desde=2026-12-01&hasta=2026-12-09").json()
        assert "comercios" in dash and dash["total_gastos_anterior"] is not None


# ---------------------------------------------------------------------------
# Entradas, salidas y neto (p. ej. juego: salen 3.000, entran 3.500 → +500)
# ---------------------------------------------------------------------------
def test_categoria_mixta_muestra_entradas_salidas_y_neto():
    s = make_session()
    add(s, "j1", date(2026, 11, 3), -3000.0, "Ocio y cultura", "APUESTA")
    add(s, "j2", date(2026, 11, 20), 3500.0, "Ocio y cultura", "PREMIO")
    add(s, "r1", date(2026, 11, 5), -40.0, "Restaurantes y bares")
    add(s, "j3", date(2026, 12, 2), -100.0, "Ocio y cultura", "APUESTA")
    gastos, ingresos = stats.split(stats.transactions(s, date(2026, 11, 1), date(2026, 11, 30)))
    ocio = next(b for b in ingresos if b["category_name"] == "Ocio y cultura")
    assert (ocio["total"], ocio["entradas"], ocio["salidas"]) == (500.0, 3500.0, 3000.0)
    assert [b["category_name"] for b in gastos] == ["Restaurantes y bares"]

    m = stats.matrix(s, meses=2, today=HOY)
    assert m["meses"] == ["2026-11", "2026-12"]
    fila = next(r for r in m["filas"] if r["name"] == "Ocio y cultura")
    assert [(v["entradas"], v["salidas"], v["neto"]) for v in fila["valores"]] == [
        (3500.0, 3000.0, 500.0), (0.0, 100.0, -100.0)]
    assert (fila["entradas"], fila["salidas"], fila["neto"], fila["media"]) == (3500.0, 3100.0, 400.0, 200.0)
    nov = m["totales"][0]
    assert (nov["ingresos"], nov["gastos"], nov["balance"]) == (500.0, 40.0, 460.0)  # cuadra con el Resumen


def test_la_matriz_no_cuenta_traspasos_y_ordena_ingresos_primero():
    s = make_session()
    t = db.Category(name="Traspasos", emoji="🔄", color="#999", kind="traspaso")
    s.add(t)
    s.commit()
    add(s, "t1", date(2026, 12, 1), -300.0, "Traspasos")
    add(s, "n1", date(2026, 12, 1), 2000.0, "Nómina / Ingresos")
    add(s, "s1", date(2026, 12, 2), -60.0, "Supermercado")
    add(s, "p1", date(2026, 12, 3), -15.0, None, "PAGO BIZUM ANA P G")
    m = stats.matrix(s, meses=1, today=HOY)
    assert [r["name"] for r in m["filas"]] == ["Nómina / Ingresos", "Supermercado", "Sin clasificar"]
    assert m["totales"][0] == {"mes": "2026-12", "gastos": 75.0, "ingresos": 2000.0, "balance": 1925.0}
