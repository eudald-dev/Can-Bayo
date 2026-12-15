"""Interfaz común de los proveedores de Casa y tipos normalizados.

Cada fabricante o servicio (LG ThinQ, Home Connect, SmartThings, Spotify…) implementa
`Provider` y traduce su API a este modelo. La UI y el servicio solo conocen este modelo.

Estado normalizado por tipo (`kind`):
  washer / dishwasher → power, phase, program, program_label, remaining_min, door_open,
                        remote_start_allowed, finish_at
  tv                  → power, volume, muted, input, channel
  player              → playing, title, artist, volume, output
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol

KINDS = ("washer", "dishwasher", "tv", "player")
PHASES = ("apagado", "listo", "programado", "en_marcha", "pausado", "terminado", "error")
RUNNING_PHASES = ("programado", "en_marcha", "pausado")


class ProviderError(Exception):
    """Error con código estable (05-api): la UI enseña un texto fijo por código."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass
class DeviceInfo:
    external_id: str
    kind: str
    name: str


@dataclass
class Command:
    action: str
    params: dict = field(default_factory=dict)


class Provider(Protocol):
    key: str  # "fake", "lg_thinq", "home_connect"…
    label: str  # nombre visible
    auth: str  # "none" | "token" | "oauth"
    help: str  # cómo conseguir el token o qué hace falta (se enseña en Ajustes)

    def connect(self, payload: dict) -> dict:
        """Valida lo que manda el usuario (p. ej. un token) y devuelve las credenciales a guardar."""

    def list_devices(self, creds: dict) -> list[DeviceInfo]: ...

    def get_state(self, creds: dict, external_id: str) -> dict: ...

    def capabilities(self, creds: dict, external_id: str) -> dict: ...

    def send(self, creds: dict, external_id: str, cmd: Command) -> None:
        """Envía la orden. Lanza ProviderError si el proveedor la rechaza."""
