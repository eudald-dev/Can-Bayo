"""Cliente de GoCardless Bank Account Data (ex-Nordigen) + sincronización.

Documentación: https://bankaccountdata.gocardless.com/api/docs
Flujo PSD2:
  1. Pedir token de acceso con secret_id / secret_key.
  2. Listar bancos del país (institutions).
  3. Crear una "requisition" -> devuelve un link al que mandas al usuario.
  4. El usuario entra en su banco, autoriza (login + 2FA) y vuelve al redirect.
  5. Leer la requisition -> lista de cuentas (accounts).
  6. Leer transacciones de cada cuenta.

El token de acceso dura 24h; lo cacheamos en memoria y lo refrescamos.
"""

from __future__ import annotations

import time
import uuid
from datetime import date, datetime, timedelta, timezone

import httpx
from sqlalchemy.orm import Session

from . import categorization as cat
from . import database as db
from .config import get_settings

settings = get_settings()

# Banco de pruebas de GoCardless: permite probar TODO el flujo sin un banco real.
SANDBOX_INSTITUTION_ID = "SANDBOXFINANCE_SFIN0000"


class GoCardlessError(Exception):
    pass


class GoCardlessClient:
    def __init__(self) -> None:
        self._access_token: str | None = None
        self._access_expires: float = 0.0

    def _ensure_token(self) -> str:
        if not settings.gocardless_configured:
            raise GoCardlessError(
                "Faltan GOCARDLESS_SECRET_ID / GOCARDLESS_SECRET_KEY en el .env"
            )
        if self._access_token and time.time() < self._access_expires - 60:
            return self._access_token
        resp = httpx.post(
            f"{settings.gocardless_base_url}/token/new/",
            json={
                "secret_id": settings.gocardless_secret_id,
                "secret_key": settings.gocardless_secret_key,
            },
            timeout=30,
        )
        if resp.status_code != 200:
            raise GoCardlessError(f"No se pudo obtener token ({resp.status_code}): {resp.text}")
        data = resp.json()
        self._access_token = data["access"]
        self._access_expires = time.time() + int(data.get("access_expires", 86400))
        return self._access_token

    def _headers(self) -> dict:
        return {"Authorization": f"Bearer {self._ensure_token()}", "Accept": "application/json"}

    def _get(self, path: str) -> dict:
        resp = httpx.get(f"{settings.gocardless_base_url}{path}", headers=self._headers(), timeout=60)
        if resp.status_code >= 400:
            raise GoCardlessError(f"GET {path} -> {resp.status_code}: {resp.text}")
        return resp.json()

    def _post(self, path: str, payload: dict) -> dict:
        resp = httpx.post(
            f"{settings.gocardless_base_url}{path}", headers=self._headers(), json=payload, timeout=60
        )
        if resp.status_code >= 400:
            raise GoCardlessError(f"POST {path} -> {resp.status_code}: {resp.text}")
        return resp.json()

    # -- API pública -------------------------------------------------------

    def list_institutions(self, country: str | None = None) -> list[dict]:
        country = country or settings.default_country
        return self._get(f"/institutions/?country={country}")

    def create_requisition(self, institution_id: str) -> dict:
        reference = uuid.uuid4().hex
        return self._post(
            "/requisitions/",
            {
                "redirect": settings.gocardless_redirect_url,
                "institution_id": institution_id,
                "reference": reference,
                "user_language": "ES",
            },
        )

    def get_requisition(self, requisition_id: str) -> dict:
        return self._get(f"/requisitions/{requisition_id}/")

    def get_account_details(self, account_id: str) -> dict:
        return self._get(f"/accounts/{account_id}/details/")

    def get_account_balances(self, account_id: str) -> dict:
        return self._get(f"/accounts/{account_id}/balances/")

    def get_transactions(self, account_id: str) -> dict:
        return self._get(f"/accounts/{account_id}/transactions/")


client = GoCardlessClient()


# ---------------------------------------------------------------------------
# Mapeo de los datos del banco a nuestro modelo
# ---------------------------------------------------------------------------
def _parse_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return datetime.strptime(value[:10], "%Y-%m-%d").date()
    except ValueError:
        return None


def _extract_counterparty(raw: dict) -> str:
    amount = float(raw.get("transactionAmount", {}).get("amount", 0))
    # Si es gasto, la contraparte suele ser el acreedor; si es ingreso, el deudor.
    if amount < 0:
        return raw.get("creditorName") or raw.get("debtorName") or ""
    return raw.get("debtorName") or raw.get("creditorName") or ""


def _extract_description(raw: dict) -> str:
    parts = raw.get("remittanceInformationUnstructuredArray")
    if isinstance(parts, list) and parts:
        return " ".join(str(p) for p in parts)
    return (
        raw.get("remittanceInformationUnstructured")
        or raw.get("additionalInformation")
        or raw.get("proprietaryBankTransactionCode")
        or ""
    )


def _external_id(raw: dict, account_id: str) -> str:
    return (
        raw.get("transactionId")
        or raw.get("internalTransactionId")
        or f"{account_id}:{raw.get('bookingDate','')}:{raw.get('transactionAmount',{}).get('amount','')}:{_extract_description(raw)[:40]}"
    )


def upsert_transactions(session: Session, account: db.Account, raw_txns: list[dict], bank_status: str) -> int:
    """Inserta movimientos nuevos (idempotente por external_id). Devuelve nº de nuevos."""
    added = 0
    borrados = db.deleted_ids(session, account.id)
    inicio = db.data_start(session)
    for raw in raw_txns:
        ext_id = _external_id(raw, account.id)
        if ext_id in borrados:
            continue
        fecha = _parse_date(raw.get("bookingDate") or raw.get("valueDate"))
        if inicio and fecha and fecha < inicio:
            continue
        exists = (
            session.query(db.Transaction)
            .filter_by(account_id=account.id, external_id=ext_id)
            .first()
        )
        if exists:
            continue
        description = _extract_description(raw)
        counterparty = _extract_counterparty(raw)
        amount = float(raw.get("transactionAmount", {}).get("amount", 0))
        currency = raw.get("transactionAmount", {}).get("currency", account.currency)

        category_id = cat.classify(session, description, counterparty, amount)
        status = "pendiente" if category_id is None else "auto"

        session.add(
            db.Transaction(
                account_id=account.id,
                external_id=ext_id,
                booking_date=_parse_date(raw.get("bookingDate") or raw.get("valueDate")),
                value_date=_parse_date(raw.get("valueDate")),
                amount=amount,
                currency=currency,
                description=description,
                counterparty=counterparty,
                mcc=str(raw.get("merchantCategoryCode") or ""),
                bank_status=bank_status,
                category_id=category_id,
                status=status,
            )
        )
        added += 1
    session.commit()
    return added


def sync_account(session: Session, account: db.Account) -> int:
    data = client.get_transactions(account.id)
    txns = data.get("transactions", {})
    new = 0
    new += upsert_transactions(session, account, txns.get("booked", []), "booked")
    new += upsert_transactions(session, account, txns.get("pending", []), "pending")

    # Actualizar saldo
    try:
        balances = client.get_account_balances(account.id).get("balances", [])
        if balances:
            account.balance = float(balances[0].get("balanceAmount", {}).get("amount", account.balance))
    except GoCardlessError:
        pass

    account.last_synced_at = datetime.now(timezone.utc)
    session.commit()
    return new


def link_requisition_accounts(session: Session, req_row: db.Requisition) -> list[db.Account]:
    """Tras la autorización, descarga las cuentas de la requisition."""
    remote = client.get_requisition(req_row.id)
    req_row.status = remote.get("status", req_row.status)
    if remote.get("status") == "LN" and req_row.expires_at is None:
        # Consentimiento típico PSD2: 90 días.
        req_row.expires_at = datetime.now(timezone.utc) + timedelta(days=90)

    accounts: list[db.Account] = []
    for acc_id in remote.get("accounts", []):
        account = session.get(db.Account, acc_id)
        if account is None:
            account = db.Account(id=acc_id, requisition_id=req_row.id)
            session.add(account)
        try:
            details = client.get_account_details(acc_id).get("account", {})
            account.iban = details.get("iban", account.iban or "")
            account.name = details.get("name") or details.get("product") or account.name or "Cuenta"
            account.owner_name = details.get("ownerName", account.owner_name or "")
            account.currency = details.get("currency", account.currency or "EUR")
        except GoCardlessError:
            pass
        account.institution_name = req_row.institution_name
        accounts.append(account)
    session.commit()
    return accounts
