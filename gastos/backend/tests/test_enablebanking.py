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
