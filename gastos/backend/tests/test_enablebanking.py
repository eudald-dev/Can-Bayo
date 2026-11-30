"""Tests del conector de Enable Banking: firma del JWT y mapeo de movimientos.

Para la firma generamos una clave RSA de prueba (no hace falta la real).
"""

import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import jwt as pyjwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from app import enablebanking as eb
from app.config import get_settings


def _write_key(tmp_path) -> tuple[str, str]:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    priv_pem = key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.NoEncryption(),
    ).decode()
    pub_pem = key.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    ).decode()
    p = tmp_path / "key.pem"
    p.write_text(priv_pem)
    return str(p), pub_pem


def test_jwt_firma_y_claims(tmp_path, monkeypatch):
    path, pub_pem = _write_key(tmp_path)
    s = get_settings()
    monkeypatch.setattr(s, "enable_application_id", "app-123")
    monkeypatch.setattr(s, "enable_private_key_path", path)

    token = eb.EnableBankingClient()._jwt()

    # Cabecera: alg RS256 y kid = application id
    header = pyjwt.get_unverified_header(token)
    assert header["alg"] == "RS256"
    assert header["kid"] == "app-123"

    # Payload: se verifica con la clave pública
    decoded = pyjwt.decode(token, pub_pem, algorithms=["RS256"], audience="api.enablebanking.com")
    assert decoded["iss"] == "enablebanking.com"
    assert decoded["aud"] == "api.enablebanking.com"
    assert decoded["exp"] - decoded["iat"] <= 86400


def test_mapea_gasto_dbit():
    raw = {
        "entry_reference": "T1",
        "transaction_amount": {"amount": "42.15", "currency": "EUR"},
        "credit_debit_indicator": "DBIT",
        "status": "BOOK",
        "booking_date": "2026-11-20",
        "remittance_information": ["COMPRA MERCADONA"],
        "creditor": {"name": "MERCADONA"},
    }
    m = eb._map_transaction(raw)
    assert m["amount"] == -42.15
    assert m["bank_status"] == "booked"
    assert m["counterparty"] == "MERCADONA"
    assert "MERCADONA" in m["description"]


def test_mapea_ingreso_crdt_y_pendiente():
    raw = {
        "transaction_amount": {"amount": "1850.00", "currency": "EUR"},
        "credit_debit_indicator": "CRDT",
        "status": "PDNG",
        "booking_date": "2026-11-19",
        "remittance_information": "NOMINA",
        "debtor": {"name": "EMPRESA SL"},
    }
    m = eb._map_transaction(raw)
    assert m["amount"] == 1850.0
    assert m["bank_status"] == "pending"
    assert m["counterparty"] == "EMPRESA SL"


def test_account_uid_str_o_dict():
    assert eb._account_uid("uid-1") == "uid-1"
    assert eb._account_uid({"uid": "uid-2"}) == "uid-2"


# ---------------------------------------------------------------------------
# Flujo completo con la API simulada (formas de respuesta del ejemplo oficial:
# enablebanking-api-samples/python_example/account_information.py)
# ---------------------------------------------------------------------------
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import categorization as cat
from app import database as db


def _db():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    db.Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine)()
    cat.seed_categories_and_rules(s)
    return s


class FakeAPI:
    def __init__(self):
        self.calls = []

    def get(self, path):
        self.calls.append(("GET", path))
        if path.startswith("/aspsps"):
            return {"aspsps": [{"name": "Mock ASPSP", "country": "FI", "maximum_consent_validity": 30 * 86400}]}
        if path.endswith("/balances"):
            return {"balances": [
                {"balance_type": "CLBD", "balance_amount": {"amount": "900.00", "currency": "EUR"}},
                {"balance_type": "ITAV", "balance_amount": {"amount": "1234.56", "currency": "EUR"}},
            ]}
        if "/transactions" in path:
            if "continuation_key=page2" in path:
                return {"transactions": [{
                    "entry_reference": "T2",
                    "transaction_amount": {"amount": "13.99", "currency": "EUR"},
                    "credit_debit_indicator": "DBIT", "status": "BOOK",
                    "booking_date": "2026-11-21", "remittance_information": ["NETFLIX.COM"],
                }], "continuation_key": None}
            return {"transactions": [{
                "entry_reference": "T1",
                "transaction_amount": {"amount": "42.15", "currency": "EUR"},
                "credit_debit_indicator": "DBIT", "status": "BOOK",
                "booking_date": "2026-11-20", "remittance_information": ["COMPRA"],
                "creditor": {"name": "MERCADONA"},
            }], "continuation_key": "page2"}
        raise AssertionError(path)

    def post(self, path, payload):
        self.calls.append(("POST", path, payload))
        if path == "/auth":
            return {"url": "https://tilisy.enablebanking.com/auth?x=1", "authorization_id": "auth-1"}
        if path == "/sessions":
            assert payload == {"code": "the-code"}
            return {
                "session_id": "sess-1",
                "aspsp": {"name": "Mock ASPSP", "country": "FI"},
                "access": {"valid_until": "2026-12-30T00:00:00+00:00"},
                "accounts": [{"uid": "acc-uid-1", "account_id": {"iban": "FI0000000000000001"},
                              "name": "Cuenta corriente", "currency": "EUR"}],
            }
        raise AssertionError(path)


def _patch(monkeypatch):
    fake = FakeAPI()
    monkeypatch.setattr(eb.client, "_get", fake.get)
    monkeypatch.setattr(eb.client, "_post", fake.post)
    return fake


def test_auth_respeta_maximo_de_consentimiento_del_banco(monkeypatch):
    fake = _patch(monkeypatch)
    s = get_settings()
    monkeypatch.setattr(s, "enable_consent_days", 90)
    r = eb.client.start_auth("Mock ASPSP", "FI")
    body = [c for c in fake.calls if c[0] == "POST"][0][2]
    assert r["url"].startswith("https://")
    assert body["aspsp"] == {"name": "Mock ASPSP", "country": "FI"}
    assert body["psu_type"] == "personal"
    assert body["state"] == r["state"]
    from datetime import datetime, timezone
    days = (datetime.fromisoformat(body["access"]["valid_until"]) - datetime.now(timezone.utc)).days
    assert 28 <= days <= 30  # recortado al máximo del banco (30), no 90


def test_sesion_cuentas_y_sync_paginado(monkeypatch):
    _patch(monkeypatch)
    s = _db()
    accounts = eb.register_session_accounts(s, "the-code")
    assert [a.id for a in accounts] == ["acc-uid-1"]
    acc = accounts[0]
    assert acc.iban == "FI0000000000000001"
    req = s.get(db.Requisition, "sess-1")
    assert req.reference == "eb:sess-1"
    assert req.expires_at.year == 2026 and req.expires_at.month == 12

    nuevos = eb.sync_account(s, acc)
    assert nuevos == 2  # dos páginas
    assert acc.balance == 1234.56  # prefiere el saldo disponible (ITAV)
    txns = {t.external_id: t for t in s.query(db.Transaction).all()}
    assert txns["T1"].amount == -42.15
    assert s.get(db.Category, txns["T1"].category_id).name == "Supermercado"
    assert s.get(db.Category, txns["T2"].category_id).name == "Suscripciones"

    # Repetir la sincronización no duplica
    assert eb.sync_account(s, acc) == 0
    # Solo cuenta como cuenta de Enable Banking la de la sesión
    assert [a.id for a in eb.enable_banking_accounts(s)] == ["acc-uid-1"]


def test_callback_valida_el_state_en_servidor(monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import app

    _patch(monkeypatch)
    monkeypatch.setattr(eb, "sync_account", lambda session, acc, days=90: 0)
    with TestClient(app) as c:
        # state desconocido -> 400
        assert c.post("/api/eb/callback", json={"code": "the-code", "state": "nope"}).status_code == 400
        st = c.post("/api/eb/connect", json={"aspsp_name": "Mock ASPSP", "country": "FI"}).json()["state"]
        r = c.post("/api/eb/callback", json={"code": "the-code", "state": st})
        assert r.status_code == 200, r.text
        assert r.json()[0]["id"] == "acc-uid-1"
        # el state es de un solo uso
        assert c.post("/api/eb/callback", json={"code": "the-code", "state": st}).status_code == 400
