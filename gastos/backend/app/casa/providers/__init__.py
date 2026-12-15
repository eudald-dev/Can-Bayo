"""Registro de proveedores disponibles en esta instalación."""

from __future__ import annotations

from ...config import get_settings
from .base import Provider


def available() -> dict[str, Provider]:
    """Proveedores que se pueden conectar. Los reales se añaden aquí cuando se confirmen las
    marcas de los aparatos (spec Q-001, tareas T-010 a T-012)."""
    providers: dict[str, Provider] = {}
    if get_settings().casa_fake:
        from .fake import FakeProvider

        providers["fake"] = FakeProvider()
    return providers


def get(key: str) -> Provider | None:
    return available().get(key)
