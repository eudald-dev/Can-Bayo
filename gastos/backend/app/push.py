"""Avisos al móvil u ordenador con Web Push, sin servicios de terceros que lean nada.

El navegador nos da una dirección de su servicio de push (Google, Mozilla, Apple…) y dos
claves. Cada aviso se cifra para ESE navegador (RFC 8291, aes128gcm): el servicio de push
solo transporta un bloque cifrado, nunca ve tus cifras. Nos identificamos con VAPID
(RFC 8292): un JWT ES256 firmado con una clave que se genera aquí la primera vez
(`vapid_private.pem`, ignorada por git como todos los .pem).

Sin dependencias nuevas: cryptography + PyJWT + httpx, que ya usa la app.
"""

from __future__ import annotations

import base64
import json
import logging
import os
import struct
import time
from urllib.parse import urlparse

import httpx
import jwt
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from . import database as db
from .config import get_settings

log = logging.getLogger("gastos.push")
RECORD_SIZE = 4096


def b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def b64url_decode(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _hkdf(salt: bytes, ikm: bytes, info: bytes, length: int) -> bytes:
    return HKDF(algorithm=hashes.SHA256(), length=length, salt=salt, info=info).derive(ikm)


def encrypt(payload: bytes, p256dh: str, auth: str, *, salt: bytes | None = None,
            server_key: ec.EllipticCurvePrivateKey | None = None) -> bytes:
    """Cifra el aviso para un navegador concreto (RFC 8291, un solo registro aes128gcm)."""
    ua_public = b64url_decode(p256dh)
    auth_secret = b64url_decode(auth)
    server_key = server_key or ec.generate_private_key(ec.SECP256R1())
    as_public = server_key.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    ua_key = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), ua_public)
    shared = server_key.exchange(ec.ECDH(), ua_key)
    ikm = _hkdf(auth_secret, shared, b"WebPush: info\x00" + ua_public + as_public, 32)
    salt = salt or os.urandom(16)
    cek = _hkdf(salt, ikm, b"Content-Encoding: aes128gcm\x00", 16)
    nonce = _hkdf(salt, ikm, b"Content-Encoding: nonce\x00", 12)
    body = AESGCM(cek).encrypt(nonce, payload + b"\x02", None)  # 0x02 = último registro
    header = salt + struct.pack("!L", RECORD_SIZE) + bytes([len(as_public)]) + as_public
    return header + body


# ---------------------------------------------------------------------------
# VAPID: la identidad de este servidor ante los servicios de push
# ---------------------------------------------------------------------------
VAPID_SETTING = "vapid_private_pem"
_vapid_cache: ec.EllipticCurvePrivateKey | None = None


def _load(pem: str) -> ec.EllipticCurvePrivateKey:
    key = serialization.load_pem_private_key(pem.encode(), password=None)
    assert isinstance(key, ec.EllipticCurvePrivateKey)
    return key


def vapid_key() -> ec.EllipticCurvePrivateKey:
    """La identidad de este servidor ante los servicios de push.

    Se guarda en la base de datos (tabla settings): en Vercel no hay disco persistente y, si la
    clave cambiara, los dispositivos ya suscritos dejarían de recibir avisos. Se crea sola la
    primera vez."""
    global _vapid_cache
    if _vapid_cache is not None:
        return _vapid_cache
    db.Base.metadata.create_all(db.engine, tables=[db.Setting.__table__])
    with db.SessionLocal() as session:
        row = session.get(db.Setting, VAPID_SETTING)
        if row is None or not row.value:
            pem = ec.generate_private_key(ec.SECP256R1()).private_bytes(
                serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                serialization.NoEncryption()).decode()
            try:
                session.add(db.Setting(key=VAPID_SETTING, value=pem))
                session.commit()
            except IntegrityError:  # otra instancia la creó a la vez: se usa la suya
                session.rollback()
                row = session.get(db.Setting, VAPID_SETTING)
                pem = row.value
        else:
            pem = row.value
    _vapid_cache = _load(pem)
    return _vapid_cache


def public_key() -> str:
    """Clave pública (applicationServerKey) que necesita el navegador para suscribirse."""
    return b64url(vapid_key().public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))


def vapid_headers(endpoint: str) -> dict[str, str]:
    u = urlparse(endpoint)
    claims = {"aud": f"{u.scheme}://{u.netloc}", "exp": int(time.time()) + 12 * 3600,
              "sub": get_settings().push_contact}
    token = jwt.encode(claims, vapid_key(), algorithm="ES256")
    return {"Authorization": f"vapid t={token}, k={public_key()}"}


# ---------------------------------------------------------------------------
# Envío
# ---------------------------------------------------------------------------
def notification(title: str, body: str, url: str = "/", tag: str = "") -> dict:
    """Formato que entiende el service worker de Angular (ngsw): muestra el aviso y, al
    tocarlo, abre la app en `url`."""
    return {"notification": {
        "title": title, "body": body, "icon": "/icon-192.png", "badge": "/icon-192.png",
        "tag": tag or url, "renotify": True, "lang": "es",
        "data": {"onActionClick": {"default": {"operation": "navigateLastFocusedOrOpen", "url": url}}},
    }}


def send(sub: db.PushSubscription, message: dict, client: httpx.Client | None = None) -> int:
    body = encrypt(json.dumps(message).encode(), sub.p256dh, sub.auth)
    headers = {
        **vapid_headers(sub.endpoint),
        "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
        "TTL": str(24 * 3600), "Urgency": "normal",
    }
    if client is None:
        with httpx.Client(timeout=10) as c:
            return c.post(sub.endpoint, content=body, headers=headers).status_code
    return client.post(sub.endpoint, content=body, headers=headers).status_code


def send_all(session: Session, message: dict) -> int:
    """Envía a todos los dispositivos suscritos. Borra los que ya no existen (404/410).
    Nunca lanza: un aviso que no llega no debe romper una sincronización."""
    sent = 0
    subs = session.query(db.PushSubscription).all()
    if not subs:
        return 0
    with httpx.Client(timeout=10) as client:
        for sub in subs:
            try:
                code = send(sub, message, client)
            except Exception as e:  # red caída, servicio de push lento…
                log.warning("Aviso no enviado: %s", e)
                continue
            if code in (404, 410):
                session.delete(sub)
            elif 200 <= code < 300:
                sent += 1
            else:
                log.warning("El servicio de push respondió %s", code)
    session.commit()
    return sent
