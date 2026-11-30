"""Conector de Enable Banking (https://enablebanking.com).

Autenticación: JWT firmado con RS256 usando tu clave privada RSA.
  - header:  {"typ":"JWT","alg":"RS256","kid":"<APPLICATION_ID>"}
  - payload: {"iss":"enablebanking.com","aud":"api.enablebanking.com","iat":now,"exp":now+<=86400}
  - cabecera: Authorization: Bearer <jwt>

Flujo de consentimiento (lectura de cuentas, AIS):
  1. GET  /aspsps?country=ES          -> lista de bancos
  2. POST /auth                        -> devuelve una URL; el usuario autoriza en su banco
  3. (el banco redirige con ?code=... a tu redirect_url)
  4. POST /sessions {code}             -> crea sesión y devuelve las cuentas
  5. GET  /accounts/{uid}/transactions -> movimientos
"""

from __future__ import annotations

import time
import uuid
from datetime import date, datetime, timedelta, timezone

import httpx
import jwt
from sqlalchemy.orm import Session

from . import categorization as cat
from . import database as db
from .config import get_settings

settings = get_settings()


class EnableBankingError(Exception):
    pass


class EnableBankingClient:
    def __init__(self) -> None:
        self._token: str | None = None
        self._token_exp: float = 0.0
        self._private_key: str | None = None

    def _load_key(self) -> str:
        if self._private_key is None:
            if not settings.enable_private_key_path:
                raise EnableBankingError("Falta ENABLE_PRIVATE_KEY_PATH en el .env")
            try:
                with open(settings.enable_private_key_path, "r", encoding="utf-8") as f:
                    self._private_key = f.read()
            except OSError as e:
                raise EnableBankingError(f"No se pudo leer la clave privada: {e}")
        return self._private_key

    def _jwt(self) -> str:
        if not settings.enable_configured:
            raise EnableBankingError(
                "Faltan ENABLE_APPLICATION_ID / ENABLE_PRIVATE_KEY_PATH en el .env"
            )
        if self._token and time.time() < self._token_exp - 60:
            return self._token
        now = int(time.time())
        ttl = 3600
        payload = {
            "iss": "enablebanking.com",
            "aud": "api.enablebanking.com",
            "iat": now,
            "exp": now + ttl,
        }
        headers = {"typ": "JWT", "alg": "RS256", "kid": settings.enable_application_id}
        self._token = jwt.encode(payload, self._load_key(), algorithm="RS256", headers=headers)
        self._token_exp = now + ttl
        return self._token

    def _headers(self) -> dict:
        return {"Authorization": f"Bearer {self._jwt()}", "Content-Type": "application/json"}

    def _get(self, path: str) -> dict:
        r = httpx.get(f"{settings.enable_base_url}{path}", headers=self._headers(), timeout=60)
        if r.status_code >= 400:
            raise EnableBankingError(f"GET {path} -> {r.status_code}: {r.text}")
        return r.json()

    def _post(self, path: str, payload: dict) -> dict:
        r = httpx.post(
            f"{settings.enable_base_url}{path}", headers=self._headers(), json=payload, timeout=60
        )
        if r.status_code >= 400:
            raise EnableBankingError(f"POST {path} -> {r.status_code}: {r.text}")
        return r.json()

    # -- API pública -------------------------------------------------------

    def application(self) -> dict:
        return self._get("/application")

    def list_aspsps(self, country: str | None = None) -> list[dict]:
        country = country or settings.default_country
        return self._get(f"/aspsps?country={country}").get("aspsps", [])

    def start_auth(self, aspsp_name: str, country: str) -> dict:
        valid_until = datetime.now(timezone.utc) + timedelta(days=settings.enable_consent_days)
        state = uuid.uuid4().hex
        body = {
            "access": {"valid_until": valid_until.isoformat()},
            "aspsp": {"name": aspsp_name, "country": country},
            "state": state,
            "redirect_url": settings.enable_redirect_url,
            "psu_type": "personal",
        }
        resp = self._post("/auth", body)
        resp["state"] = state
        return resp

    def create_session(self, code: str) -> dict:
        return self._post("/sessions", {"code": code})

    def get_account_details(self, account_uid: str) -> dict:
        return self._get(f"/accounts/{account_uid}/details")

    def get_account_balances(self, account_uid: str) -> dict:
        return self._get(f"/accounts/{account_uid}/balances")

    def get_transactions(self, account_uid: str, date_from: date, continuation_key: str | None = None) -> dict:
        path = f"/accounts/{account_uid}/transactions?date_from={date_from.isoformat()}"
        if continuation_key:
            path += f"&continuation_key={continuation_key}"
        return self._get(path)


client = EnableBankingClient()


# ---------------------------------------------------------------------------
# Mapeo de datos de Enable Banking a nuestro modelo
# ---------------------------------------------------------------------------
def _num(value) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def _parse_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return datetime.strptime(str(value)[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def _account_uid(acc) -> str:
    """Las cuentas pueden venir como str (uid) o como dict."""
    if isinstance(acc, str):
        return acc
    return acc.get("uid") or acc.get("account_id", {}).get("iban", "") or acc.get("identification", "")


def _map_transaction(raw: dict) -> dict:
    amount = _num(raw.get("transaction_amount", {}).get("amount", 0))
    currency = raw.get("transaction_amount", {}).get("currency", "EUR")
    # El importe viene siempre positivo; el signo lo da el indicador.
    if raw.get("credit_debit_indicator") == "DBIT":
        amount = -abs(amount)
    else:
        amount = abs(amount)

    rinfo = raw.get("remittance_information")
    if isinstance(rinfo, list):
        description = " ".join(str(x) for x in rinfo)
    else:
        description = str(rinfo or "")

    if amount < 0:
        counterparty = (raw.get("creditor") or {}).get("name", "") or (raw.get("debtor") or {}).get("name", "")
    else:
        counterparty = (raw.get("debtor") or {}).get("name", "") or (raw.get("creditor") or {}).get("name", "")

    ext = (
        raw.get("entry_reference")
        or raw.get("transaction_id")
        or f"{raw.get('booking_date','')}:{amount}:{description[:40]}"
    )
    bank_status = "pending" if raw.get("status") == "PDNG" else "booked"
    return {
        "external_id": str(ext),
        "booking_date": _parse_date(raw.get("booking_date") or raw.get("value_date")),
        "value_date": _parse_date(raw.get("value_date")),
        "amount": amount,
        "currency": currency,
        "description": description,
        "counterparty": counterparty,
        "mcc": str(raw.get("merchant_category_code") or ""),
        "bank_status": bank_status,
    }


def upsert_transactions(session: Session, account: db.Account, raw_txns: list[dict]) -> int:
    added = 0
    for raw in raw_txns:
        m = _map_transaction(raw)
        if session.query(db.Transaction).filter_by(
            account_id=account.id, external_id=m["external_id"]
        ).first():
            continue
        category_id = cat.classify(session, m["description"], m["counterparty"])
        session.add(
            db.Transaction(
                account_id=account.id,
                category_id=category_id,
                status="pendiente" if category_id is None else "auto",
                **m,
            )
        )
        added += 1
    session.commit()
    return added


def sync_account(session: Session, account: db.Account, days: int = 90) -> int:
    date_from = (datetime.now(timezone.utc) - timedelta(days=days)).date()
    new = 0
    continuation = None
    for _ in range(20):  # como mucho 20 páginas
        data = client.get_transactions(account.id, date_from, continuation)
        new += upsert_transactions(session, account, data.get("transactions", []))
        continuation = data.get("continuation_key")
        if not continuation:
            break

    try:
        balances = client.get_account_balances(account.id).get("balances", [])
        if balances:
            account.balance = _num(balances[0].get("balance_amount", {}).get("amount", account.balance))
    except EnableBankingError:
        pass

    account.last_synced_at = datetime.now(timezone.utc)
    session.commit()
    return new


def register_session_accounts(session: Session, code: str) -> list[db.Account]:
    """Crea la sesión a partir del `code` del redirect y guarda las cuentas."""
    result = client.create_session(code)
    session_id = result.get("session_id", "")
    aspsp = result.get("aspsp", {}) or {}
    bank_name = aspsp.get("name", "Banco")

    # Guardamos una 'requisition' por sesión para registrar la caducidad.
    req = db.Requisition(
        id=session_id or uuid.uuid4().hex,
        reference=session_id,
        institution_id=bank_name,
        institution_name=bank_name,
        status="LN",
        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.enable_consent_days),
    )
    session.merge(req)
    session.flush()

    accounts: list[db.Account] = []
    raw_accounts = result.get("accounts", [])
    accounts_data = {a.get("uid"): a for a in result.get("accounts_data", []) if isinstance(a, dict)}

    for acc in raw_accounts:
        uid = _account_uid(acc)
        if not uid:
            continue
        account = session.get(db.Account, uid)
        if account is None:
            account = db.Account(id=uid, requisition_id=req.id)
            session.add(account)
        detail = acc if isinstance(acc, dict) else accounts_data.get(uid, {})
        if not detail:
            try:
                detail = client.get_account_details(uid).get("account", {}) or client.get_account_details(uid)
            except EnableBankingError:
                detail = {}
        account.iban = (detail.get("account_id") or {}).get("iban", account.iban or "")
        account.name = detail.get("name") or detail.get("product") or account.name or "Cuenta"
        account.currency = detail.get("currency", account.currency or "EUR")
        account.institution_name = bank_name
        accounts.append(account)
    session.commit()
    return accounts
