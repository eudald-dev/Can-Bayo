"""Cifrado de las credenciales de los proveedores (tokens de fabricantes, OAuth de la música).

Nunca se guardan en claro ni salen del backend (spec RN-009). La clave es CASA_ENCRYPTION_KEY
(Fernet). En local, si no está, se deriva del secreto de sesión: cambiar la contraseña obliga a
volver a conectar los proveedores. En Vercel es obligatoria (si falta, Casa queda desactivada).
"""

from __future__ import annotations

import base64
import hashlib
import json

from cryptography.fernet import Fernet, InvalidToken

from ..config import get_settings
from .providers.base import ProviderError


def _key() -> bytes | None:
    s = get_settings()
    if s.casa_encryption_key.strip():
        return s.casa_encryption_key.strip().encode()
    if s.serverless:
        return None
    from ..auth import _secret

    return base64.urlsafe_b64encode(hashlib.sha256(("casa-creds:" + _secret()).encode()).digest())


def available() -> bool:
    return _key() is not None


def encrypt(data: dict) -> str:
    key = _key()
    if key is None:
        raise ProviderError("casa_inactiva", "Falta CASA_ENCRYPTION_KEY")
    return Fernet(key).encrypt(json.dumps(data).encode()).decode()


def decrypt(token: str) -> dict:
    key = _key()
    if key is None:
        raise ProviderError("casa_inactiva", "Falta CASA_ENCRYPTION_KEY")
    try:
        return json.loads(Fernet(key).decrypt(token.encode()))
    except (InvalidToken, ValueError):
        # Clave cambiada (p. ej. otra contraseña) o datos corruptos: hay que volver a conectar.
        raise ProviderError("token_expired", "Hay que volver a conectar este proveedor")
