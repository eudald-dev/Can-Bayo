"""API de Casa (/api/casa). Contratos en docs/spec/05-api.md (API-001 a API-007 y API-012)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..auth import require_auth
from ..deps import get_db
from . import service
from .providers.base import ProviderError

router = APIRouter(prefix="/api/casa", tags=["casa"], dependencies=[Depends(require_auth)])

_STATUS = {
    "not_supported": 400,
    "remote_start_disabled": 409,
    "door_open": 409,
    "busy": 409,
    "provider_unavailable": 503,
    "token_expired": 503,
    "timeout": 503,
    "casa_inactiva": 503,
}


def _fail(e: ProviderError) -> HTTPException:
    return HTTPException(status_code=_STATUS.get(e.code, 502), detail={"code": e.code, "message": e.message})


class CommandIn(BaseModel):
    action: str = Field(min_length=1, max_length=40)
    params: dict[str, Any] = Field(default_factory=dict)
    source: str = "app"


class DevicePatch(BaseModel):
    name: str | None = Field(default=None, max_length=60)
    notify_finish: bool | None = None


@router.get("/status")
def casa_status():
    return service.health()


@router.get("/devices")
def devices(refresh: bool = False, session: Session = Depends(get_db)):
    return service.list_devices(session, refresh=refresh)


@router.get("/devices/{device_id}")
def device(device_id: int, session: Session = Depends(get_db)):
    try:
        return service.device_detail(session, device_id)
    except LookupError:
        raise HTTPException(status_code=404, detail="Aparato no encontrado")
    except ProviderError as e:
        raise _fail(e)


@router.patch("/devices/{device_id}")
def patch_device(device_id: int, body: DevicePatch, session: Session = Depends(get_db)):
    try:
        return service.update_device(session, device_id, body.name, body.notify_finish)
    except LookupError:
        raise HTTPException(status_code=404, detail="Aparato no encontrado")


@router.post("/devices/{device_id}/commands", status_code=202)
def command(device_id: int, body: CommandIn, session: Session = Depends(get_db)):
    try:
        return service.send_command(session, device_id, body.action, body.params, body.source)
    except LookupError:
        raise HTTPException(status_code=404, detail="Aparato no encontrado")
    except ProviderError as e:
        raise _fail(e)


@router.get("/providers")
def providers(session: Session = Depends(get_db)):
    return service.list_providers(session)


@router.post("/providers/{provider}/connect")
def connect(provider: str, body: dict[str, Any] | None = None, session: Session = Depends(get_db)):
    try:
        return service.connect(session, provider, body or {})
    except ProviderError as e:
        raise _fail(e)


@router.delete("/providers/{provider}")
def disconnect(provider: str, session: Session = Depends(get_db)):
    try:
        service.disconnect(session, provider)
    except LookupError:
        raise HTTPException(status_code=404, detail="No estaba conectado")
    return {"ok": True}


@router.get("/history")
def history(limit: int = Query(default=100, ge=1, le=100), session: Session = Depends(get_db)):
    return service.history(session, limit)


@router.get("/running")
def running(session: Session = Depends(get_db)):
    return service.running(session)
