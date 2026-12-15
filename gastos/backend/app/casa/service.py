"""Lógica de Casa: conexiones, aparatos, órdenes e historial.

Reglas de la spec que se aplican aquí:
  RN-005  solo se inicia un programa si el aparato permite el inicio remoto y la puerta está cerrada.
  RN-007  nunca se asume éxito: la orden queda «enviando» hasta que el estado lo refleja; a los
          10 s sin reflejo pasa a «no_confirmada». Una orden en curso bloquea otra al mismo aparato.
  RN-009  las credenciales solo existen cifradas en la base de datos.
  RNF-004 un proveedor caído no rompe la lista: sus aparatos salen sin conexión con el último estado.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from .. import database as db
from . import crypto
from . import providers as registry
from .providers.base import RUNNING_PHASES, Command, Provider, ProviderError

CONFIRM_SECONDS = 10
HISTORY_KEEP = 1000

# Cómo se reconoce en el estado que una orden se ha cumplido (RN-007). Las órdenes sin
# entrada aquí (volumen, canal, siguiente canción…) se dan por cumplidas si el proveedor no da error.
_EXPECT = {
    "start_program": lambda s: s.get("phase") in ("en_marcha", "programado"),
    "stop": lambda s: s.get("phase") in ("listo", "apagado", "terminado"),
    "pause": lambda s: s.get("phase") == "pausado",
    "resume": lambda s: s.get("phase") == "en_marcha",
    "power_on": lambda s: s.get("power") is True,
    "power_off": lambda s: s.get("power") is False,
    "play": lambda s: s.get("playing") is True,
    "play_context": lambda s: s.get("playing") is True,
    "pause_music": lambda s: s.get("playing") is False,
}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(d: datetime | None) -> datetime | None:
    if d is not None and d.tzinfo is None:  # SQLite devuelve fechas sin zona
        return d.replace(tzinfo=timezone.utc)
    return d


def status() -> dict:
    """¿Se puede usar Casa en esta instalación?"""
    if not crypto.available():
        return {"activa": False, "motivo": "Falta CASA_ENCRYPTION_KEY en las variables de entorno."}
    return {"activa": True, "motivo": None}


def require_active() -> None:
    st = status()
    if not st["activa"]:
        raise ProviderError("casa_inactiva", st["motivo"])


# ---------------------------------------------------------------------------
# Conexiones
# ---------------------------------------------------------------------------
def list_providers(session: Session) -> list[dict]:
    conns = {c.provider: c for c in session.query(db.ProviderConnection).all()}
    counts: dict[str, int] = {}
    for d in session.query(db.Device).filter_by(enabled=True).all():
        counts[d.provider] = counts.get(d.provider, 0) + 1
    out = []
    for key, p in registry.available().items():
        c = conns.get(key)
        out.append({
            "provider": key, "label": p.label, "auth": p.auth, "help": p.help,
            "status": c.status if c else None,
            "expires_at": _aware(c.expires_at).isoformat() if c and c.expires_at else None,
            "devices": counts.get(key, 0) if c else 0,
            "last_error": (c.last_error or None) if c else None,
        })
    return out


def _provider(key: str) -> Provider:
    p = registry.get(key)
    if p is None:
        raise ProviderError("not_supported", "Proveedor no disponible en esta instalación")
    return p


def connect(session: Session, key: str, payload: dict) -> dict:
    require_active()
    p = _provider(key)
    if p.auth == "oauth":
        # Los proveedores OAuth (p. ej. Spotify, Home Connect) se añadirán con su callback.
        raise ProviderError("not_supported", "Este proveedor se conecta con OAuth (aún no disponible)")
    creds = p.connect(payload or {})
    conn = session.query(db.ProviderConnection).filter_by(provider=key).one_or_none()
    if conn is None:
        conn = db.ProviderConnection(provider=key)
        session.add(conn)
    conn.credentials_enc = crypto.encrypt(creds)
    conn.status, conn.last_error, conn.updated_at = "ok", "", _now()
    found = _discover(session, p, creds)
    session.commit()
    return {"status": "ok", "devices": found}


def _discover(session: Session, p: Provider, creds: dict) -> int:
    infos = p.list_devices(creds)
    existing = {d.external_id: d for d in session.query(db.Device).filter_by(provider=p.key).all()}
    order = session.query(db.Device).count()
    for info in infos:
        d = existing.get(info.external_id)
        if d is None:
            d = db.Device(provider=p.key, external_id=info.external_id, kind=info.kind, name=info.name,
                          sort_order=order)
            order += 1
            session.add(d)
        d.enabled, d.online = True, True
        try:
            d.capabilities = json.dumps(p.capabilities(creds, info.external_id))
            d.last_state = json.dumps(p.get_state(creds, info.external_id))
            d.last_seen_at = _now()
        except ProviderError:
            d.online = False
    return len(infos)


def disconnect(session: Session, key: str) -> None:
    conn = session.query(db.ProviderConnection).filter_by(provider=key).one_or_none()
    if conn is None:
        raise LookupError(key)
    session.delete(conn)
    for d in session.query(db.Device).filter_by(provider=key).all():
        d.enabled = False
    session.commit()


def _creds(session: Session, key: str) -> dict:
    conn = session.query(db.ProviderConnection).filter_by(provider=key).one_or_none()
    if conn is None:
        raise ProviderError("provider_unavailable", "Proveedor sin conectar")
    try:
        return crypto.decrypt(conn.credentials_enc)
    except ProviderError as e:
        conn.status, conn.last_error = "caducada", e.message
        session.commit()
        raise


# ---------------------------------------------------------------------------
# Aparatos
# ---------------------------------------------------------------------------
def _out(d: db.Device, with_caps: bool = False) -> dict:
    o = {
        "id": d.id, "provider": d.provider, "kind": d.kind, "name": d.name, "room": d.room,
        "online": bool(d.online), "notify_finish": bool(d.notify_finish),
        "last_seen_at": _aware(d.last_seen_at).isoformat() if d.last_seen_at else None,
        "state": json.loads(d.last_state or "{}"),
    }
    if with_caps:
        o["capabilities"] = json.loads(d.capabilities or "{}")
    return o


def _refresh(session: Session, d: db.Device, creds_cache: dict) -> None:
    """Consulta el estado al proveedor. Si falla, el aparato queda sin conexión (RNF-004)."""
    try:
        if d.provider not in creds_cache:
            creds_cache[d.provider] = _creds(session, d.provider)
        creds = creds_cache[d.provider]
        if isinstance(creds, ProviderError):
            raise creds
        state = _provider(d.provider).get_state(creds, d.external_id)
        d.last_state, d.last_seen_at, d.online = json.dumps(state), _now(), True
    except ProviderError as e:
        creds_cache.setdefault(d.provider, e)
        d.online = False
    _resolve_pending(session, d)


def _resolve_pending(session: Session, d: db.Device) -> None:
    state = json.loads(d.last_state or "{}")
    limit = _now() - timedelta(seconds=CONFIRM_SECONDS)
    for c in session.query(db.DeviceCommand).filter_by(device_id=d.id, status="enviando").all():
        check = _EXPECT.get(c.action)
        if d.online and check and check(state):
            c.status, c.confirmed_at = "confirmada", _now()
        elif _aware(c.requested_at) < limit:
            c.status = "no_confirmada"


def list_devices(session: Session, refresh: bool = False) -> list[dict]:
    devices = (session.query(db.Device).filter_by(enabled=True)
               .order_by(db.Device.sort_order.asc(), db.Device.id.asc()).all())
    if refresh and crypto.available():
        cache: dict = {}
        for d in devices:
            _refresh(session, d, cache)
        session.commit()
    return [_out(d) for d in devices]


def _device(session: Session, device_id: int) -> db.Device:
    d = session.get(db.Device, device_id)
    if d is None or not d.enabled:
        raise LookupError(device_id)
    return d


def device_detail(session: Session, device_id: int) -> dict:
    require_active()
    d = _device(session, device_id)
    _refresh(session, d, {})
    session.commit()
    out = _out(d, with_caps=True)
    pending = (session.query(db.DeviceCommand).filter_by(device_id=d.id)
               .order_by(db.DeviceCommand.id.desc()).first())
    out["last_command"] = _cmd_out(pending, d) if pending else None
    return out


def update_device(session: Session, device_id: int, name: str | None, notify_finish: bool | None) -> dict:
    d = _device(session, device_id)
    if name is not None and name.strip():
        d.name = name.strip()[:60]
    if notify_finish is not None:
        d.notify_finish = notify_finish
    session.commit()
    return _out(d)


# ---------------------------------------------------------------------------
# Órdenes
# ---------------------------------------------------------------------------
def send_command(session: Session, device_id: int, action: str, params: dict, source: str = "app",
                 scene_id: int | None = None) -> dict:
    require_active()
    d = _device(session, device_id)
    caps = json.loads(d.capabilities or "{}")
    if action not in caps.get("actions", []):
        raise ProviderError("not_supported", "Este aparato no admite esa acción")

    recent = _now() - timedelta(seconds=CONFIRM_SECONDS)
    busy = (session.query(db.DeviceCommand)
            .filter(db.DeviceCommand.device_id == d.id, db.DeviceCommand.status == "enviando").all())
    if any(_aware(c.requested_at) >= recent for c in busy):
        raise ProviderError("busy", "Ya hay una orden en curso para este aparato")

    creds = _creds(session, d.provider)
    p = _provider(d.provider)
    if action == "start_program":  # RN-005: se comprueba con el estado real, no con el guardado
        state = p.get_state(creds, d.external_id)
        if not state.get("remote_start_allowed"):
            raise ProviderError("remote_start_disabled", "El inicio remoto no está activado en el aparato")
        if state.get("door_open"):
            raise ProviderError("door_open", "La puerta está abierta")

    cmd = db.DeviceCommand(device_id=d.id, action=action, params=json.dumps(params or {}),
                           source=source if source in ("app", "panel", "escena") else "app", scene_id=scene_id)
    session.add(cmd)
    session.flush()
    try:
        p.send(creds, d.external_id, Command(action, params or {}))
    except ProviderError as e:
        cmd.status, cmd.error_code = "fallida", e.code
        session.commit()
        raise
    try:
        state = p.get_state(creds, d.external_id)
        d.last_state, d.last_seen_at, d.online = json.dumps(state), _now(), True
    except ProviderError:
        state = json.loads(d.last_state or "{}")
    check = _EXPECT.get(action)
    if check is None or check(state):
        cmd.status, cmd.confirmed_at = "confirmada", _now()
    if action == "start_program":
        d.last_state = json.dumps({**state, "cycle_notified": False})
    _trim_history(session)
    session.commit()
    return {"command_id": cmd.id, "status": cmd.status, "device": _out(d)}


def _trim_history(session: Session) -> None:
    ids = [i for (i,) in session.query(db.DeviceCommand.id).order_by(db.DeviceCommand.id.desc())
           .offset(HISTORY_KEEP).limit(500).all()]
    if ids:
        session.query(db.DeviceCommand).filter(db.DeviceCommand.id.in_(ids)).delete(synchronize_session=False)


def _cmd_out(c: db.DeviceCommand, d: db.Device | None = None) -> dict:
    req, conf = _aware(c.requested_at), _aware(c.confirmed_at)
    return {
        "id": c.id, "device_id": c.device_id, "device_name": d.name if d else None,
        "action": c.action, "params": json.loads(c.params or "{}"), "source": c.source,
        "status": c.status, "error_code": c.error_code or None,
        "requested_at": req.isoformat() if req else None,
        "confirmed_at": conf.isoformat() if conf else None,
        "seconds_to_confirm": round((conf - req).total_seconds(), 1) if req and conf else None,
    }


def history(session: Session, limit: int = 100) -> list[dict]:
    limit = max(1, min(limit, 100))
    names = {d.id: d for d in session.query(db.Device).all()}
    rows = session.query(db.DeviceCommand).order_by(db.DeviceCommand.id.desc()).limit(limit).all()
    return [_cmd_out(c, names.get(c.device_id)) for c in rows]


def running(session: Session) -> list[dict]:
    """Aparatos en marcha según el último estado guardado (para el Resumen; no consulta a nadie)."""
    out = []
    for d in session.query(db.Device).filter_by(enabled=True).all():
        s = json.loads(d.last_state or "{}")
        if s.get("phase") in RUNNING_PHASES or s.get("playing") or (d.kind == "tv" and s.get("power")):
            out.append(_out(d))
    return out


def health() -> dict:
    st = status()
    return {**st, "proveedores": sorted(registry.available().keys())}


__all__ = [
    "status", "list_providers", "connect", "disconnect", "list_devices", "device_detail",
    "update_device", "send_command", "history", "running", "health", "ProviderError",
]
