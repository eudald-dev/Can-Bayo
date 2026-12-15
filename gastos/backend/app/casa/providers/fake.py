"""Proveedor simulado: una lavadora, un lavavajillas, una tele y un reproductor de música.

Sirve para desarrollar y probar Casa sin aparatos reales (CASA_FAKE=1). El estado vive en
memoria del proceso, así que solo tiene sentido en local y en los tests, nunca en Vercel.
El tiempo va acelerado: 1 segundo real = 1 minuto de programa.
"""

from __future__ import annotations

import time
from copy import deepcopy

from .base import Command, DeviceInfo, ProviderError

SECONDS_PER_MIN = 1.0
_clock = time.monotonic  # los tests lo sustituyen para avanzar el tiempo

_PROGRAMS = {
    "washer": [
        {"id": "cotton", "label": "Algodón", "duration_min": 119, "options": [
            {"id": "temp", "label": "Temperatura", "values": [20, 30, 40, 60], "default": 40, "unit": "°"},
            {"id": "spin", "label": "Centrifugado", "values": [800, 1000, 1200, 1400], "default": 1200, "unit": " rpm"}]},
        {"id": "synthetics", "label": "Sintéticos", "duration_min": 89, "options": [
            {"id": "temp", "label": "Temperatura", "values": [20, 30, 40], "default": 30, "unit": "°"}]},
        {"id": "quick", "label": "Rápido 30'", "duration_min": 30, "options": []},
        {"id": "wool", "label": "Lana", "duration_min": 45, "options": []},
    ],
    "dishwasher": [
        {"id": "eco", "label": "Eco 50°", "duration_min": 195, "options": []},
        {"id": "auto", "label": "Auto 45-65°", "duration_min": 135, "options": []},
        {"id": "quick", "label": "Rápido 45°", "duration_min": 29, "options": []},
        {"id": "intensive", "label": "Intensivo 70°", "duration_min": 160, "options": []},
    ],
}
_INPUTS = ["TV", "HDMI 1", "HDMI 2", "Netflix", "YouTube"]
_OUTPUTS = [{"id": "salon", "name": "Altavoz salón"}, {"id": "movil", "name": "Móvil"}]
_PLAYLISTS = [
    {"uri": "fake:playlist:cocinar", "name": "Para cocinar"},
    {"uri": "fake:playlist:relax", "name": "Relax"},
    {"uri": "fake:playlist:fiesta", "name": "Fiesta"},
]
_TRACKS = {
    "fake:playlist:cocinar": [("Canción para cocinar", "Artista simulado"), ("Otra de cocinar", "Banda de prueba")],
    "fake:playlist:relax": [("Tarde tranquila", "Artista simulado"), ("Mar en calma", "Banda de prueba")],
    "fake:playlist:fiesta": [("Viernes", "Artista simulado"), ("Hasta tarde", "Banda de prueba")],
}

_DEVICES = [
    DeviceInfo("fake-washer", "washer", "Lavadora"),
    DeviceInfo("fake-dishwasher", "dishwasher", "Lavavajillas"),
    DeviceInfo("fake-tv", "tv", "Tele del salón"),
    DeviceInfo("fake-player", "player", "Música"),
]


def _initial() -> dict[str, dict]:
    appliance = {"power": True, "phase": "listo", "program": None, "program_label": None,
                 "remaining_min": None, "door_open": False, "remote_start_allowed": True, "finish_at": None}
    return {
        "fake-washer": {**appliance, "_end": None, "_paused_left": None},
        "fake-dishwasher": {**appliance, "_end": None, "_paused_left": None},
        "fake-tv": {"power": False, "volume": 18, "muted": False, "input": "TV", "channel": 1},
        "fake-player": {"playing": False, "title": None, "artist": None, "volume": 35, "output": "salon",
                        "_playlist": None, "_track": 0},
    }


_SIM: dict[str, dict] = _initial()


def reset() -> None:
    """Vuelve al estado inicial (tests)."""
    global _SIM
    _SIM = _initial()


def set_state(external_id: str, **values) -> None:
    """Fuerza valores del simulador (tests y demostraciones: p. ej. sin inicio remoto)."""
    _SIM[external_id].update(values)


def _tick(s: dict) -> None:
    """Avanza un ciclo en marcha según el reloj."""
    if s.get("phase") == "en_marcha" and s.get("_end") is not None:
        left = (s["_end"] - _clock()) / SECONDS_PER_MIN
        if left <= 0:
            s.update(phase="terminado", remaining_min=0, _end=None, remote_start_allowed=False)
        else:
            s["remaining_min"] = max(1, round(left))


class FakeProvider:
    key = "fake"
    label = "Aparatos simulados"
    auth = "none"
    help = "Lavadora, lavavajillas, tele y música de prueba para usar la app sin aparatos reales."

    def connect(self, payload: dict) -> dict:
        return {"demo": True}

    def list_devices(self, creds: dict) -> list[DeviceInfo]:
        return list(_DEVICES)

    def _get(self, external_id: str) -> dict:
        if external_id not in _SIM:
            raise ProviderError("not_supported", "Aparato desconocido")
        return _SIM[external_id]

    def _kind(self, external_id: str) -> str:
        return next(d.kind for d in _DEVICES if d.external_id == external_id)

    def get_state(self, creds: dict, external_id: str) -> dict:
        s = self._get(external_id)
        _tick(s)
        return {k: v for k, v in deepcopy(s).items() if not k.startswith("_")}

    def capabilities(self, creds: dict, external_id: str) -> dict:
        kind = self._kind(external_id)
        if kind in ("washer", "dishwasher"):
            return {"actions": ["start_program", "pause", "resume", "stop"],
                    "programs": deepcopy(_PROGRAMS[kind]), "finish_at": True}
        if kind == "tv":
            return {"actions": ["power_on", "power_off", "volume_up", "volume_down", "mute", "set_input", "channel"],
                    "inputs": list(_INPUTS), "power_on_supported": True}
        return {"actions": ["play", "pause_music", "next", "previous", "set_volume", "transfer", "play_context"],
                "outputs": deepcopy(_OUTPUTS), "playlists": deepcopy(_PLAYLISTS)}

    def send(self, creds: dict, external_id: str, cmd: Command) -> None:
        s = self._get(external_id)
        _tick(s)
        kind = self._kind(external_id)
        a, p = cmd.action, cmd.params or {}
        if kind in ("washer", "dishwasher"):
            self._appliance(kind, s, a, p)
        elif kind == "tv":
            self._tv(s, a, p)
        else:
            self._player(s, a, p)

    # -- lavadora y lavavajillas -------------------------------------------------
    def _appliance(self, kind: str, s: dict, a: str, p: dict) -> None:
        if a == "start_program":
            if not s["remote_start_allowed"]:
                raise ProviderError("remote_start_disabled", "El inicio remoto no está activado en el aparato")
            if s["door_open"]:
                raise ProviderError("door_open", "La puerta está abierta")
            prog = next((x for x in _PROGRAMS[kind] if x["id"] == p.get("program")), None)
            if prog is None:
                raise ProviderError("not_supported", "Programa no disponible")
            label = prog["label"]
            opts = p.get("options") or {}
            if "temp" in opts and prog["id"] != "quick":
                label = f"{label} {opts['temp']}°"
            s.update(program=prog["id"], program_label=label)
            if p.get("finish_at"):
                s.update(phase="programado", finish_at=p["finish_at"], remaining_min=prog["duration_min"])
                return
            s.update(phase="en_marcha", remaining_min=prog["duration_min"], finish_at=None,
                     _end=_clock() + prog["duration_min"] * SECONDS_PER_MIN)
        elif a == "pause":
            if s["phase"] != "en_marcha":
                raise ProviderError("not_supported", "No hay ningún programa en marcha")
            s.update(phase="pausado", _paused_left=s["remaining_min"], _end=None)
        elif a == "resume":
            if s["phase"] != "pausado":
                raise ProviderError("not_supported", "El programa no está en pausa")
            left = s["_paused_left"] or 1
            s.update(phase="en_marcha", _end=_clock() + left * SECONDS_PER_MIN, _paused_left=None)
        elif a == "stop":
            s.update(phase="listo", program=None, program_label=None, remaining_min=None, finish_at=None,
                     _end=None, _paused_left=None)
        else:
            raise ProviderError("not_supported", "Acción no disponible")

    # -- tele --------------------------------------------------------------------
    def _tv(self, s: dict, a: str, p: dict) -> None:
        if a == "power_on":
            s["power"] = True
            return
        if a == "power_off":
            s["power"] = False
            return
        if not s["power"]:
            raise ProviderError("not_supported", "La tele está apagada")
        if a == "volume_up":
            s.update(volume=min(100, s["volume"] + 1), muted=False)
        elif a == "volume_down":
            s.update(volume=max(0, s["volume"] - 1))
        elif a == "mute":
            s["muted"] = not s["muted"]
        elif a == "set_input":
            if p.get("input") not in _INPUTS:
                raise ProviderError("not_supported", "Entrada desconocida")
            s["input"] = p["input"]
        elif a == "channel":
            step = p.get("step")
            if step in (1, -1):
                s["channel"] = max(1, s["channel"] + step)
            elif isinstance(p.get("number"), int) and p["number"] > 0:
                s["channel"] = p["number"]
            else:
                raise ProviderError("not_supported", "Canal no válido")
        else:
            raise ProviderError("not_supported", "Acción no disponible")

    # -- música ------------------------------------------------------------------
    def _player(self, s: dict, a: str, p: dict) -> None:
        def load_track():
            tracks = _TRACKS.get(s["_playlist"] or "", [])
            if tracks:
                s["title"], s["artist"] = tracks[s["_track"] % len(tracks)]

        if a == "play_context":
            if p.get("uri") not in _TRACKS:
                raise ProviderError("not_supported", "Lista desconocida")
            s.update(_playlist=p["uri"], _track=0, playing=True)
            if p.get("output"):
                s["output"] = p["output"]
            load_track()
        elif a == "play":
            if not s["_playlist"]:
                s.update(_playlist=_PLAYLISTS[0]["uri"], _track=0)
            s["playing"] = True
            load_track()
        elif a == "pause_music":
            s["playing"] = False
        elif a in ("next", "previous"):
            if not s["_playlist"]:
                raise ProviderError("not_supported", "No suena nada")
            s["_track"] += 1 if a == "next" else -1
            load_track()
        elif a == "set_volume":
            level = p.get("level")
            if not isinstance(level, int) or not 0 <= level <= 100:
                raise ProviderError("not_supported", "Volumen no válido")
            s["volume"] = level
        elif a == "transfer":
            if p.get("output") not in {o["id"] for o in _OUTPUTS}:
                raise ProviderError("not_supported", "Dispositivo desconocido")
            s["output"] = p["output"]
        else:
            raise ProviderError("not_supported", "Acción no disponible")
