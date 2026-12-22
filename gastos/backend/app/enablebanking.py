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
from urllib.parse import quote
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
            if settings.enable_private_key.strip():
                # Variable de entorno (Vercel): los saltos de línea pueden venir como «\n» literales.
                self._private_key = settings.enable_private_key.strip().replace("\\n", "\n")
            elif not settings.enable_private_key_path:
                raise EnableBankingError("Falta ENABLE_PRIVATE_KEY_PATH (o ENABLE_PRIVATE_KEY) en el .env")
            else:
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
        r = httpx.get(f"{settings.enable_base_url}{path}", headers=self._headers(), timeout=90)
        if r.status_code == 429 or (r.status_code >= 400 and "RATE_LIMIT" in r.text):
            # Muchos bancos (PSD2) solo dejan ~4 consultas al día sin el usuario delante.
            raise EnableBankingError(
                "El banco limita las consultas (unas 4 al día). Los datos se actualizarán solos en unas horas.")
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
        """Lista bancos. Con country vacío devuelve todos (útil en Sandbox, donde
        los bancos de prueba son de Finlandia: "Nordea", "Mock ASPSP"...)."""
        path = f"/aspsps?country={country}" if country else "/aspsps"
        return self._get(path).get("aspsps", [])

    def _consent_days(self, aspsp_name: str, country: str) -> int:
        """Días de consentimiento, sin pasar el máximo que permite el banco
        (`maximum_consent_validity`, en segundos). Si se pide más, /auth falla."""
        days = settings.enable_consent_days
        try:
            for a in self.list_aspsps(country):
                if a.get("name") == aspsp_name and a.get("maximum_consent_validity"):
                    max_days = int(a["maximum_consent_validity"]) // 86400
                    if max_days > 0:
                        days = min(days, max_days)
                    break
        except EnableBankingError:
            pass
        return days

    def start_auth(self, aspsp_name: str, country: str) -> dict:
        days = self._consent_days(aspsp_name, country)
        valid_until = datetime.now(timezone.utc) + timedelta(days=days)
        state = uuid.uuid4().hex
        body = {
            "access": {"valid_until": valid_until.isoformat()},
            "aspsp": {"name": aspsp_name, "country": country},
            "state": state,
            "redirect_url": settings.bank_redirect_url,
            "psu_type": "personal",
        }
        resp = self._post("/auth", body)
        resp["state"] = state
        return resp

    def create_session(self, code: str) -> dict:
        return self._post("/sessions", {"code": code})

    def get_session(self, session_id: str) -> dict:
        """Estado de una sesión ya autorizada y los uid de todas sus cuentas (`accounts`)."""
        return self._get(f"/sessions/{session_id}")

    def get_account_details(self, account_uid: str) -> dict:
        return self._get(f"/accounts/{account_uid}/details")

    def get_account_balances(self, account_uid: str) -> dict:
        return self._get(f"/accounts/{account_uid}/balances")

    def get_transactions(self, account_uid: str, date_from: date, continuation_key: str | None = None,
                         strategy: str | None = None) -> dict:
        """strategy="longest": Enable Banking busca el periodo más largo que da el banco (date_from
        es solo el límite inferior). Recomendado en la primera descarga: justo después de autorizar
        muchos bancos dan uno o más años, y pasada ~1 hora solo los últimos 90 días."""
        path = f"/accounts/{account_uid}/transactions?date_from={date_from.isoformat()}"
        if strategy:
            path += f"&strategy={strategy}"
        if continuation_key:
            path += f"&continuation_key={quote(continuation_key, safe='')}"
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


def _unless_owner(name: str) -> str:
    """El nombre, salvo que sea el tuyo (OWNER_NAMES)."""
    n = cat.normalize(name)
    return "" if any(o in n for o in cat.owner_names()) else name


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

    # La contraparte es la OTRA parte: a quien pagas (creditor) o quien te paga (debtor). Si falta,
    # el otro campo suele ser el titular de la cuenta (tú) y no sirve: una nómina parecía un traspaso.
    creditor = (raw.get("creditor") or {}).get("name", "")
    debtor = (raw.get("debtor") or {}).get("name", "")
    if amount < 0:
        counterparty = creditor or _unless_owner(debtor)
    else:
        counterparty = debtor or _unless_owner(creditor)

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


# Preferencia de tipos de saldo ISO 20022: disponible > contable > el primero.
_BALANCE_PREFERENCE = ["ITAV", "CLAV", "XPCD", "ITBD", "CLBD", "OPBD"]


def _pick_balance(balances: list[dict]) -> float | None:
    if not balances:
        return None
    by_type = {b.get("balance_type"): b for b in balances}
    chosen = next((by_type[t] for t in _BALANCE_PREFERENCE if t in by_type), balances[0])
    return _num((chosen.get("balance_amount") or {}).get("amount"))


def upsert_transactions(session: Session, account: db.Account, raw_txns: list[dict],
                        seen: set[str] | None = None) -> int:
    """Guarda los movimientos nuevos. `seen` acumula los ids de toda la sincronización:
    sirve para no meter dos veces el mismo dentro de una descarga (Enable Banking no garantiza
    ids únicos) y para saber qué cargos «en curso» ya no existen."""
    seen = seen if seen is not None else set()
    ctx = cat.classification_context(session)  # reglas leídas una vez por descarga
    borrados = db.deleted_ids(session, account.id)
    inicio = db.data_start(session)
    added = 0
    for raw in raw_txns:
        m = _map_transaction(raw)
        if inicio and m["booking_date"] and m["booking_date"] < inicio:
            continue
        ext = m["external_id"]
        if ext in seen:
            # Sin id del banco, dos movimientos idénticos el mismo día son reales: se numeran.
            if raw.get("entry_reference") or raw.get("transaction_id"):
                continue
            n = 2
            while f"{ext}#{n}" in seen:
                n += 1
            ext = m["external_id"] = f"{ext}#{n}"
        seen.add(ext)
        if ext in borrados or session.query(db.Transaction.id).filter_by(account_id=account.id, external_id=ext).first():
            continue
        category_id = cat.classify(session, m["description"], m["counterparty"], m["amount"], m["mcc"], ctx)
        session.add(
            db.Transaction(
                account_id=account.id,
                category_id=category_id,
                status="pendiente" if category_id is None else "auto",
                # En euros ya; en otra moneda se rellena con el cambio del BCE al acabar (RN-010).
                amount_eur=m["amount"] if (m["currency"] or "EUR").upper() == "EUR" else None,
                **m,
            )
        )
        added += 1
    session.commit()
    return added


FIRST_SYNC_DAYS = 730  # primera descarga: hasta 2 años (lo que dé el banco)
OVERLAP_DAYS = 10      # las siguientes repasan unos días atrás (cargos que pasan de «en curso» a firmes)


def sync_account(session: Session, account: db.Account) -> int:
    today = datetime.now(timezone.utc).date()
    first = account.last_synced_at is None
    if first:
        date_from, strategy = today - timedelta(days=FIRST_SYNC_DAYS), "longest"
    else:
        last = account.last_synced_at.date()
        date_from, strategy = min(last, today) - timedelta(days=OVERLAP_DAYS), None
    new = 0
    seen: set[str] = set()
    continuation = None
    complete = False
    # Con "longest" Enable Banking puede devolver páginas vacías con continuation_key: hay que seguir.
    for _ in range(200):
        data = client.get_transactions(account.id, date_from, continuation, strategy)
        new += upsert_transactions(session, account, data.get("transactions", []), seen)
        continuation = data.get("continuation_key")
        if not continuation:
            complete = True
            break

    if complete:
        _drop_vanished_pending(session, account, date_from, seen)

    try:
        balances = client.get_account_balances(account.id).get("balances", [])
        best = _pick_balance(balances)
        if best is not None:
            account.balance = best
            account.balance_at = datetime.now(timezone.utc)  # «Del banco · hace 2 h» (RN-011)
    except EnableBankingError:
        pass

    account.last_synced_at = datetime.now(timezone.utc)
    session.commit()
    return new


def _drop_vanished_pending(session: Session, account: db.Account, date_from: date, seen: set[str]) -> None:
    """Un cargo «en curso» (p. ej. una compra con tarjeta) cambia de id cuando el banco lo
    confirma: el viejo ya no aparece en la descarga y se borra para no contarlo dos veces."""
    stale = (
        session.query(db.Transaction)
        .filter(db.Transaction.account_id == account.id, db.Transaction.bank_status == "pending",
                db.Transaction.booking_date >= date_from)
        .all()
    )
    for t in stale:
        if t.external_id not in seen:
            session.delete(t)
    session.commit()


EB_REF_PREFIX = "eb:"  # marca las sesiones de Enable Banking (para sincronizar solo esas)


def _parse_datetime(value) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def register_session_accounts(session: Session, code: str) -> list[db.Account]:
    """Crea la sesión a partir del `code` del redirect y guarda las cuentas.

    Respuesta de POST /sessions: {"session_id", "accounts": [{"uid", "account_id": {"iban"},
    "name", "currency", ...}], "aspsp": {"name", "country"}, "access": {"valid_until"}}.
    """
    result = client.create_session(code)
    session_id = result.get("session_id") or uuid.uuid4().hex
    aspsp = result.get("aspsp") or {}
    bank_name = aspsp.get("name", "Banco")
    valid_until = _parse_datetime((result.get("access") or {}).get("valid_until"))

    # Una 'requisition' por sesión: sirve para mostrar la caducidad del permiso.
    req = db.Requisition(
        id=session_id,
        reference=f"{EB_REF_PREFIX}{session_id}",
        institution_id=f"{bank_name} ({aspsp.get('country', '')})".strip(),
        institution_name=bank_name,
        status="LN",
        expires_at=valid_until
        or datetime.now(timezone.utc) + timedelta(days=settings.enable_consent_days),
    )
    session.merge(req)
    session.flush()

    accounts: list[db.Account] = []
    for acc in result.get("accounts", []):
        account = _save_account(session, req, acc, bank_name)
        if account is not None:
            accounts.append(account)
    session.commit()
    return accounts


def _save_account(session: Session, req: db.Requisition, acc, bank_name: str) -> db.Account | None:
    """Guarda (o actualiza) una cuenta de una sesión. `acc` es el uid o el objeto del banco."""
    uid = _account_uid(acc)
    if not uid:
        return None
    detail = acc if isinstance(acc, dict) and len(acc) > 1 else {}
    if not detail:
        try:
            detail = client.get_account_details(uid)
        except EnableBankingError:
            detail = {}
    account = session.get(db.Account, uid)
    if account is None:
        account = db.Account(id=uid, requisition_id=req.id)
        session.add(account)
    account.requisition_id = req.id
    account.iban = (detail.get("account_id") or {}).get("iban") or account.iban or ""
    # La moneda antes de fusionar: Revolut da el mismo IBAN a sus bolsillos (EUR, HUF…), que
    # son cuentas distintas (RN-012).
    account.currency = detail.get("currency") or account.currency or "EUR"
    _merge_previous_account(session, account)
    account.name = detail.get("name") or detail.get("product") or account.name or "Cuenta"
    account.institution_name = bank_name
    return account


def recover_session_accounts(session: Session, req: db.Requisition) -> list[db.Account]:
    """Cuentas de una sesión vigente que faltan en la base de datos (p. ej. la de euros de
    Revolut que borró la fusión antigua por IBAN): se vuelven a dar de alta sin pedir permiso
    al banco otra vez. `GET /sessions/{id}` devuelve los uid de todas sus cuentas."""
    data = client.get_session(req.id)
    if str(data.get("status", "AUTHORIZED")).upper() not in ("AUTHORIZED", ""):
        return []
    known = {a for (a,) in session.query(db.Account.id)}
    nuevas = []
    for uid in data.get("accounts") or []:
        uid = _account_uid(uid)
        if uid and uid not in known:
            account = _save_account(session, req, uid, req.institution_name or "Banco")
            if account is not None:
                nuevas.append(account)
    session.commit()
    return nuevas


def _merge_previous_account(session: Session, account: db.Account) -> None:
    """Al reconectar un banco (el permiso caduca a los ~90 días) la cuenta puede llegar
    con un uid nuevo. Si ya teníamos una cuenta de Enable Banking de OTRA conexión con el
    mismo IBAN y la misma moneda, sus movimientos pasan a la nueva y la vieja se borra: así
    no se duplica nada. Nunca entre cuentas de la misma sesión ni de distinta moneda: los
    bolsillos de Revolut comparten IBAN y son cuentas distintas (RN-012)."""
    if not account.iban:
        return
    session.flush()
    olds = (
        session.query(db.Account)
        .join(db.Requisition, db.Account.requisition_id == db.Requisition.id)
        .filter(
            db.Account.iban == account.iban,
            db.Account.currency == (account.currency or "EUR"),
            db.Account.id != account.id,
            db.Account.requisition_id != account.requisition_id,
            db.Requisition.reference.like(f"{EB_REF_PREFIX}%"),
        )
        .all()
    )
    for old in olds:
        session.query(db.Transaction).filter(db.Transaction.account_id == old.id).update(
            {db.Transaction.account_id: account.id}, synchronize_session=False
        )
        account.balance = account.balance or old.balance
        session.delete(old)
    session.flush()


def enable_banking_accounts(session: Session) -> list[db.Account]:
    """Cuentas que vienen de Enable Banking (excluye CSV, demo y GoCardless)."""
    return (
        session.query(db.Account)
        .join(db.Requisition, db.Account.requisition_id == db.Requisition.id)
        .filter(db.Requisition.reference.like(f"{EB_REF_PREFIX}%"))
        .all()
    )
