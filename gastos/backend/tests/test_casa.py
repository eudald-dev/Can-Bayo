"""Casa con el proveedor simulado: conexiones, estado, órdenes y reglas RN-005, RN-007 y RN-009."""

import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import pytest
from fastapi.testclient import TestClient

from app import database as db
from app.casa import crypto
from app.casa.providers import fake
from app.config import get_settings
from app.main import app


@pytest.fixture
def casa(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "app_password", "")
    monkeypatch.setattr(s, "vercel", "")
    monkeypatch.setattr(s, "casa_fake", True)
    monkeypatch.setattr(s, "casa_encryption_key", "")
    fake.reset()
    clock = {"t": 1000.0}
    monkeypatch.setattr(fake, "_clock", lambda: clock["t"])
    with TestClient(app) as c:
        with db.SessionLocal() as session:
            for model in (db.DeviceCommand, db.Device, db.ProviderConnection):
                session.query(model).delete()
            session.commit()
        c.clock = clock
        yield c


def _connect(c):
    r = c.post("/api/casa/providers/fake/connect", json={})
    assert r.status_code == 200 and r.json()["devices"] == 4
    return {d["kind"]: d for d in c.get("/api/casa/devices").json()}


def test_conectar_descubre_los_aparatos_y_no_devuelve_credenciales(casa):
    devs = _connect(casa)
    assert set(devs) == {"washer", "dishwasher", "tv", "player"}
    provs = casa.get("/api/casa/providers").json()
    fake_p = next(p for p in provs if p["provider"] == "fake")
    assert fake_p["status"] == "ok" and fake_p["devices"] == 4
    assert "credentials" not in str(provs) and "demo" not in str(provs)
    with db.SessionLocal() as s:  # RN-009: cifradas, nunca en claro
        enc = s.query(db.ProviderConnection).one().credentials_enc
        assert "demo" not in enc and crypto.decrypt(enc) == {"demo": True}


def test_iniciar_lavadora_confirma_y_avanza(casa):
    w = _connect(casa)["washer"]
    detail = casa.get(f"/api/casa/devices/{w['id']}").json()
    assert detail["capabilities"]["programs"][0]["id"] == "cotton"
    r = casa.post(f"/api/casa/devices/{w['id']}/commands",
                  json={"action": "start_program", "params": {"program": "quick"}})
    assert r.status_code == 202 and r.json()["status"] == "confirmada"
    assert r.json()["device"]["state"]["phase"] == "en_marcha"
    casa.clock["t"] += 31 * fake.SECONDS_PER_MIN
    st = casa.get(f"/api/casa/devices/{w['id']}").json()["state"]
    assert st["phase"] == "terminado"


def test_sin_inicio_remoto_no_se_envia_la_orden(casa):
    d = _connect(casa)["dishwasher"]
    fake.set_state("fake-dishwasher", remote_start_allowed=False)
    r = casa.post(f"/api/casa/devices/{d['id']}/commands",
                  json={"action": "start_program", "params": {"program": "eco"}})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "remote_start_disabled"
    with db.SessionLocal() as s:
        assert s.query(db.DeviceCommand).count() == 0  # ni se registra: no se ha enviado nada
    fake.set_state("fake-dishwasher", remote_start_allowed=True, door_open=True)
    r = casa.post(f"/api/casa/devices/{d['id']}/commands",
                  json={"action": "start_program", "params": {"program": "eco"}})
    assert r.json()["detail"]["code"] == "door_open"


def test_orden_que_no_se_refleja_pasa_a_no_confirmada(casa, monkeypatch):
    tv = _connect(casa)["tv"]
    monkeypatch.setattr(fake.FakeProvider, "send", lambda self, creds, ext, cmd: None)  # el aparato «no hace caso»
    r = casa.post(f"/api/casa/devices/{tv['id']}/commands", json={"action": "power_on"})
    assert r.json()["status"] == "enviando"
    again = casa.post(f"/api/casa/devices/{tv['id']}/commands", json={"action": "power_on"})
    assert again.status_code == 409 and again.json()["detail"]["code"] == "busy"
    with db.SessionLocal() as s:  # pasan más de 10 s
        c = s.query(db.DeviceCommand).one()
        c.requested_at = c.requested_at.replace(year=2020)
        s.commit()
    casa.get(f"/api/casa/devices/{tv['id']}")
    hist = casa.get("/api/casa/history").json()
    assert hist[0]["status"] == "no_confirmada" and hist[0]["device_name"] == "Tele del salón"


def test_accion_no_admitida_y_error_del_proveedor(casa):
    devs = _connect(casa)
    r = casa.post(f"/api/casa/devices/{devs['tv']['id']}/commands", json={"action": "start_program"})
    assert r.status_code == 400 and r.json()["detail"]["code"] == "not_supported"
    r = casa.post(f"/api/casa/devices/{devs['washer']['id']}/commands",
                  json={"action": "start_program", "params": {"program": "no-existe"}})
    assert r.status_code == 400
    assert casa.get("/api/casa/history").json()[0]["status"] == "fallida"


def test_un_proveedor_caido_no_rompe_la_lista(casa, monkeypatch):
    _connect(casa)

    def boom(self, creds, ext):
        raise fake.ProviderError("provider_unavailable", "caído")

    monkeypatch.setattr(fake.FakeProvider, "get_state", boom)
    r = casa.get("/api/casa/devices?refresh=1")
    assert r.status_code == 200 and all(d["online"] is False for d in r.json())
    assert all(d["state"] for d in r.json())  # último estado conocido


def test_musica_y_tele(casa):
    devs = _connect(casa)
    p = devs["player"]["id"]
    r = casa.post(f"/api/casa/devices/{p}/commands",
                  json={"action": "play_context", "params": {"uri": "fake:playlist:relax", "output": "salon"}})
    assert r.json()["status"] == "confirmada" and r.json()["device"]["state"]["playing"] is True
    tv = devs["tv"]["id"]
    casa.post(f"/api/casa/devices/{tv}/commands", json={"action": "power_on"})
    casa.post(f"/api/casa/devices/{tv}/commands", json={"action": "volume_up"})
    assert casa.get(f"/api/casa/devices/{tv}").json()["state"]["volume"] == 19
    assert len(casa.get("/api/casa/running").json()) == 2  # música sonando y tele encendida


def test_desconectar_oculta_los_aparatos(casa):
    _connect(casa)
    assert casa.delete("/api/casa/providers/fake").status_code == 200
    assert casa.get("/api/casa/devices").json() == []
    assert casa.delete("/api/casa/providers/fake").status_code == 404


def test_en_vercel_sin_clave_casa_queda_desactivada(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "vercel", "1")
    monkeypatch.setattr(s, "casa_encryption_key", "")
    assert crypto.available() is False
    monkeypatch.setattr(s, "casa_encryption_key", "x" * 43 + "=")
    assert crypto.available() is True
