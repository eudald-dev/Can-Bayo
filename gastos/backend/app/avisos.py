"""Avisos útiles (RF-029, RN-013): centro de avisos y Web Push, una sola vez por hecho.

Cada aviso se guarda en `notifications` (único por `dedupe_key`) aunque no llegue a ningún
dispositivo, y respeta las preferencias de su tipo (`settings.avisos`). Lo que depende de
movimientos nuevos usa una marca (`avisos_ultimo_id`): cada revisión repasa lo que entró desde la
anterior, venga de una sincronización programada o de la que lanzas tú. Las revisiones se hacen
con los dos cron diarios (mañana y tarde); los límites de presupuesto, al momento (`budgets`).
El contenido viaja cifrado para el navegador: el servicio de push no ve las cifras.
"""

from __future__ import annotations

import json
import logging
import re
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from . import categorization as cat
from . import database as db
from . import dinero, push, stats
from .eur import eur
from .fx import eur_of

log = logging.getLogger(__name__)

DEFAULTS: dict[str, dict] = {
    "saldo_bajo": {"activo": True, "umbral": 50.0},
    "gasto_grande": {"activo": True, "umbral": 100.0},
    "nuevos": {"activo": True},
    "resumen_semanal": {"activo": True},
    "nomina": {"activo": True},
    "permiso": {"activo": True},
    "presupuesto": {"activo": True},
}
PREFS_KEY = "avisos"
MARK_KEY = "avisos_ultimo_id"  # último movimiento ya revisado
LOW_KEY = "avisos_saldo_bajo"  # vacío = por encima del umbral; si no, cuándo se avisó
KEEP = 200
RECENT_DAYS = 7  # solo movimientos de la última semana: una primera descarga trae años
MAX_GRANDES = 3  # como mucho 3 avisos de gasto grande por revisión
NOMINA_MIN = 300.0


# ---------------------------------------------------------------------------
# Ajustes
# ---------------------------------------------------------------------------
def _get(session: Session, key: str) -> str:
    s = session.get(db.Setting, key)
    return s.value if s else ""


def _set(session: Session, key: str, value: str) -> None:
    s = session.get(db.Setting, key)
    if s:
        s.value = value
    else:
        session.add(db.Setting(key=key, value=value))
    session.commit()


def preferences(session: Session) -> dict:
    """Preferencias de cada tipo, con los valores por defecto para lo que no se haya tocado."""
    try:
        stored = json.loads(_get(session, PREFS_KEY) or "{}")
    except ValueError:
        stored = {}
    out = {}
    for kind, d in DEFAULTS.items():
        v = stored.get(kind) if isinstance(stored, dict) and isinstance(stored.get(kind), dict) else {}
        item = {"activo": bool(v.get("activo", d["activo"]))}
        if "umbral" in d:
            try:
                item["umbral"] = float(v.get("umbral", d["umbral"]))
            except (TypeError, ValueError):
                item["umbral"] = d["umbral"]
        out[kind] = item
    return out


def set_preferences(session: Session, changes: dict) -> dict:
    """Guarda lo que llega. ValueError si un tipo no existe o un umbral es negativo (API-019)."""
    prefs = preferences(session)
    for kind, v in changes.items():
        if kind not in DEFAULTS:
            raise ValueError(f"Tipo de aviso desconocido: {kind}")
        if v.get("activo") is not None:
            prefs[kind]["activo"] = bool(v["activo"])
        if v.get("umbral") is not None:
            if "umbral" not in DEFAULTS[kind]:
                raise ValueError(f"El aviso {kind} no tiene umbral")
            if float(v["umbral"]) < 0:
                raise ValueError("El umbral no puede ser negativo")
            prefs[kind]["umbral"] = round(float(v["umbral"]), 2)
    _set(session, PREFS_KEY, json.dumps(prefs))
    if changes.get("saldo_bajo", {}).get("umbral") is not None:
        _set(session, LOW_KEY, "")  # umbral nuevo: se vuelve a mirar desde cero
    return prefs


# ---------------------------------------------------------------------------
# Centro de avisos
# ---------------------------------------------------------------------------
def notify(session: Session, kind: str, key: str, title: str, body: str = "", url: str = "/",
           tag: str = "", prefs: dict | None = None) -> db.Notification | None:
    """Guarda el aviso en el centro y lo envía a los dispositivos, una sola vez por `key`.

    No hace nada si su tipo está desactivado (el de prueba siempre sale). Devuelve el aviso
    guardado, o None si ya existía o está desactivado. Nunca lanza por un push que no llega."""
    if kind != "prueba":
        prefs = prefs or preferences(session)
        if not prefs.get(kind, {}).get("activo", True):
            return None
    if session.query(db.Notification.id).filter_by(dedupe_key=key).first():
        return None
    n = db.Notification(kind=kind, dedupe_key=key, title=title, body=body, url=url)
    session.add(n)
    try:
        session.commit()
    except IntegrityError:  # otra instancia lo guardó a la vez
        session.rollback()
        return None
    n.pushed = push.send_all(session, push.notification(title, body, url, tag=tag or key))
    _prune(session)
    session.commit()
    return n


def _prune(session: Session) -> None:
    old = [i for (i,) in session.query(db.Notification.id).order_by(db.Notification.id.desc()).offset(KEEP).all()]
    if old:
        session.query(db.Notification).filter(db.Notification.id.in_(old)).delete(synchronize_session=False)


def listing(session: Session, limit: int = 50) -> dict:
    rows = session.query(db.Notification).order_by(db.Notification.id.desc()).limit(max(1, min(limit, KEEP))).all()
    unread = session.query(func.count(db.Notification.id)).filter(db.Notification.read_at.is_(None)).scalar() or 0
    return {"no_leidos": int(unread), "avisos": rows}


def mark_read(session: Session, ids: list[int] | None = None) -> int:
    q = session.query(db.Notification).filter(db.Notification.read_at.is_(None))
    if ids:
        q = q.filter(db.Notification.id.in_(ids))
    n = q.update({db.Notification.read_at: datetime.now(timezone.utc)}, synchronize_session=False)
    session.commit()
    return n


# ---------------------------------------------------------------------------
# Revisiones (las llaman los cron de la mañana y de la tarde)
# ---------------------------------------------------------------------------
def run(session: Session, tarde: bool = False, now: datetime | None = None) -> list[str]:
    """Todas las revisiones programadas. Devuelve los tipos de los avisos que han salido.
    Una revisión que falla no impide las demás."""
    now = now or datetime.now(timezone.utc)
    today = now.date()
    prefs = preferences(session)
    sent: list[str] = []
    checks = [
        lambda: check_new_movements(session, prefs, today),
        lambda: check_low_balance(session, prefs, now),
        lambda: check_permissions(session, prefs, now),
    ]
    if tarde:
        checks.append(lambda: check_weekly_summary(session, prefs, today))
    for check in checks:
        try:
            sent += check()
        except Exception as e:  # un aviso nunca debe tumbar el cron
            session.rollback()
            log.warning("Revisión de avisos fallida: %s", e)
    return sent


def _account_names(session: Session) -> dict[str, str]:
    return {a.id: (a.alias or dinero.default_name(a)) for a in session.query(db.Account).all()}


def check_new_movements(session: Session, prefs: dict, today: date) -> list[str]:
    """Gasto grande, movimientos por clasificar y nómina en lo que entró desde la última revisión."""
    T = db.Transaction
    last = session.query(func.max(T.id)).scalar() or 0
    mark = _get(session, MARK_KEY)
    _set(session, MARK_KEY, str(last))
    if not mark.isdigit():  # primera revisión: nada de avisar de lo antiguo
        return []
    if last <= int(mark):
        return []
    since = today - timedelta(days=RECENT_DAYS)
    new = (session.query(T).options(joinedload(T.category))
           .filter(T.id > int(mark), T.id <= last, T.booking_date >= since).order_by(T.id).all())
    if not new:
        return []
    sent: list[str] = []
    names = _account_names(session)

    g = prefs["gasto_grande"]
    if g["activo"]:
        big = [t for t in new if (eur_of(t) or 0) <= -g["umbral"] and not (t.category and t.category.kind == "traspaso")]
        big.sort(key=lambda t: eur_of(t) or 0)  # el mayor primero
        for t in big[:MAX_GRANDES]:
            key = _big_key(t)
            if _big_already(session, key, t.booking_date):
                continue  # el mismo cargo «en curso» ya avisado, ahora confirmado
            _, comercio = stats.merchant_label(t.description, t.counterparty, t.amount)
            body = " · ".join(x for x in (names.get(t.account_id, ""), t.category.name if t.category else "Sin clasificar") if x)
            if notify(session, "gasto_grande", key, f"Gasto de {eur(-(eur_of(t) or 0))} en {comercio}", body,
                      url="/movimientos", prefs=prefs):
                sent.append("gasto_grande")

    if prefs["nuevos"]["activo"]:
        pend = sum(1 for t in new if t.category_id is None)
        if pend:
            n = len(new)
            title = f"{n} movimiento{'s' if n != 1 else ''} nuevo{'s' if n != 1 else ''} · {pend} por clasificar"
            if notify(session, "nuevos", f"nuevos:{last}", title, "Clasifícalos en un minuto.", url="/pendientes",
                      tag="nuevos", prefs=prefs):
                sent.append("nuevos")

    if prefs["nomina"]["activo"]:
        expected = None
        for t in new:
            v = eur_of(t) or 0
            c = t.category
            if v < NOMINA_MIN or c is None or c.kind != "ingreso":
                continue
            if not any(w in cat.normalize(c.name) for w in ("nomina", "salario", "sueldo")):
                expected = expected or dinero.expected_income(session, today) or {"importe": float("inf")}
                if v < 0.6 * expected["importe"]:
                    continue
            total, _ = dinero.totals(session, today)
            if notify(session, "nomina", f"nomina:{t.id}", f"Nómina recibida: {eur(v, sign=True)}",
                      f"Ahora tienes {eur(total)} entre tus cuentas.", url="/dinero", tag="nomina", prefs=prefs):
                sent.append("nomina")
            break
    return sent


def _big_key(t: db.Transaction) -> str:
    key, _ = stats.merchant_label(t.description, t.counterparty, t.amount)
    cents = round(abs(eur_of(t) or 0) * 100)
    return f"gasto_grande:{t.account_id}:{cents}:{key}:{t.booking_date.isoformat()}"


def _big_already(session: Session, key: str, day: date) -> bool:
    """¿Ya se avisó del mismo importe en el mismo comercio y cuenta unos días antes o después?
    (un cargo «en curso» y su confirmación llegan con fechas e ids distintos)."""
    prefix = key.rsplit(":", 1)[0] + ":"
    for (k,) in session.query(db.Notification.dedupe_key).filter(db.Notification.kind == "gasto_grande"):
        if not k.startswith(prefix):
            continue
        try:
            if abs((date.fromisoformat(k[len(prefix):]) - day).days) <= 5:
                return True
        except ValueError:
            continue
    return False


def _join(names: list[str]) -> str:
    return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " y " + names[-1]


def check_low_balance(session: Session, prefs: dict, now: datetime) -> list[str]:
    """Dinero total por debajo del umbral (HU-020 CA-1): un aviso por cruce; vuelve a avisar solo
    después de haber superado el umbral otra vez."""
    p = prefs["saldo_bajo"]
    if not p["activo"]:
        return []
    total, included = dinero.totals(session, now.date())
    if not included:
        return []  # ninguna cuenta con saldo conocido
    state = _get(session, LOW_KEY)
    if total >= p["umbral"]:
        if state:
            _set(session, LOW_KEY, "")
        return []
    if state:
        return []
    names = [v["nombre"] for v in included if v["moneda"] == "EUR" or v["saldo"]]  # sin bolsillos vacíos
    body = ("Entre " + _join(names)) if len(names) > 1 else (f"En {names[0]}" if names else "")
    stamp = now.strftime("%Y-%m-%dT%H:%M:%S")
    n = notify(session, "saldo_bajo", f"saldo_bajo:{stamp}", f"Te quedan {eur(total)}", body, url="/dinero",
               tag="saldo_bajo", prefs=prefs)
    _set(session, LOW_KEY, stamp)
    return ["saldo_bajo"] if n else []


_COUNTRY = re.compile(r"\s*\([A-Z]{2}\)$")


def check_permissions(session: Session, prefs: dict, now: datetime) -> list[str]:
    """Permiso bancario (PSD2) que caduca: un aviso a 7 días o menos y otro el último día."""
    if not prefs["permiso"]["activo"]:
        return []
    sent = []
    for req in session.query(db.Requisition).filter(db.Requisition.reference.like("eb:%")).all():
        exp = req.expires_at
        if exp is None:
            continue
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        if exp < now:
            continue
        days = (exp.date() - now.date()).days
        if days > 7:
            continue
        level = 1 if days <= 1 else 7
        name = _COUNTRY.sub("", req.institution_name or req.institution_id or "tu banco")
        when = "hoy" if days <= 0 else "mañana" if days == 1 else f"en {days} días"
        if notify(session, "permiso", f"permiso:{req.id}:{level}", f"El permiso de {name} caduca {when}",
                  "Vuelve a conectarlo para seguir recibiendo movimientos.", url="/conexion",
                  tag=f"permiso-{req.id}", prefs=prefs):
            sent.append("permiso")
    return sent


def check_weekly_summary(session: Session, prefs: dict, today: date) -> list[str]:
    """Domingo por la tarde: lo gastado en la semana (lunes a hoy) frente a una semana normal
    (media de las 8 anteriores con gasto), contado como el Resumen."""
    if not prefs["resumen_semanal"]["activo"] or today.weekday() != 6:
        return []
    start = today - timedelta(days=6)
    txns = stats.transactions(session, start - timedelta(weeks=8), today)

    def spend(a: date, b: date) -> tuple[float, list[dict]]:
        g, _ = stats.split([t for t in txns if a <= t.booking_date <= b])
        return round(sum(x["total"] for x in g), 2), g

    total, rows = spend(start, today)
    prev = [spend(start - timedelta(weeks=w), start - timedelta(weeks=w) + timedelta(days=6))[0] for w in range(1, 9)]
    prev = [v for v in prev if v > 0]
    if total == 0 and not prev:
        return []  # sin movimientos con los que contar nada
    parts = []
    if prev:
        diff = total - sum(prev) / len(prev)
        parts.append("Como una semana normal" if abs(diff) < 1
                     else f"{eur(abs(diff))} {'más' if diff > 0 else 'menos'} que una semana normal")
    top = next((r for r in rows if r["category_id"] is not None), None)
    if top:
        parts.append(f"Lo que más: {top['category_name']} {eur(top['total'])}")
    year, week, _ = today.isocalendar()
    n = notify(session, "resumen_semanal", f"resumen_semanal:{year}-W{week:02d}", f"Tu semana: {eur(total)}",
               " · ".join(parts), url="/", tag="resumen_semanal", prefs=prefs)
    return ["resumen_semanal"] if n else []
