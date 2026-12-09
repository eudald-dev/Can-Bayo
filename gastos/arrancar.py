#!/usr/bin/env python3
"""Instala lo que falte y arranca "Mis Gastos" con un solo comando.

    python gastos/arrancar.py            Desarrollo: backend (:8000) + frontend (:4200) y abre el navegador.
    python gastos/arrancar.py --movil    Compila la app y la sirve en tu red local (:8000) para el móvil.
    python gastos/arrancar.py --instalar Solo instala/actualiza dependencias y crea el .env.

En VS Code: Ctrl+Shift+B (tarea "Mis Gastos: arrancar").
Funciona en Windows, Mac y Linux. Solo usa la librería estándar de Python.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import secrets
import shutil
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
VENV = BACKEND / ".venv"
WINDOWS = os.name == "nt"
VENV_PY = VENV / ("Scripts/python.exe" if WINDOWS else "bin/python")

# En Windows la consola o una salida redirigida pueden no ser UTF-8 (cp1252) y los
# símbolos ▸ ⚠ ✖ harían fallar el arranque. Forzamos UTF-8 y, si aun así no cabe, se sustituye.
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except (AttributeError, ValueError):
        pass


def say(msg: str) -> None:
    print(f"\033[1;35m▸\033[0m {msg}", flush=True)


def warn(msg: str) -> None:
    print(f"\033[1;33m⚠\033[0m  {msg}", flush=True)


def fail(msg: str) -> None:
    print(f"\033[1;31m✖\033[0m  {msg}", flush=True)
    sys.exit(1)


def run(cmd: list[str], cwd: Path) -> None:
    subprocess.run(cmd, cwd=cwd, check=True)


# ---------------------------------------------------------------------------
# Comprobaciones e instalación
# ---------------------------------------------------------------------------
def check_tools() -> str:
    if sys.version_info < (3, 10):
        fail(f"Hace falta Python 3.10 o superior (tienes {sys.version.split()[0]}). Descárgalo de python.org")
    npm = shutil.which("npm")
    if not npm:
        fail("No encuentro Node.js/npm. Instala la versión LTS desde https://nodejs.org y vuelve a ejecutar.")
    return npm


def install_backend() -> None:
    if not VENV_PY.exists():
        say("Creando el entorno de Python (solo la primera vez)…")
        run([sys.executable, "-m", "venv", str(VENV)], BACKEND)
    req = BACKEND / "requirements.txt"
    digest = hashlib.sha256(req.read_bytes()).hexdigest()
    stamp = VENV / ".requirements.sha256"
    if not stamp.exists() or stamp.read_text().strip() != digest:
        say("Instalando dependencias del backend…")
        run([str(VENV_PY), "-m", "pip", "install", "--disable-pip-version-check", "-q", "-r", str(req)], BACKEND)
        stamp.write_text(digest)


def install_frontend(npm: str) -> None:
    marker = FRONTEND / "node_modules" / ".package-lock.json"
    lock = FRONTEND / "package-lock.json"
    if not marker.exists() or lock.stat().st_mtime > marker.stat().st_mtime:
        say("Instalando dependencias del frontend (la primera vez tarda un par de minutos)…")
        run([npm, "install", "--no-fund", "--no-audit"], FRONTEND)


def ensure_env() -> dict[str, str]:
    env_file = BACKEND / ".env"
    if not env_file.exists():
        say("Creando gastos/backend/.env a partir de .env.example…")
        lines = []
        for line in (BACKEND / ".env.example").read_text(encoding="utf-8").splitlines():
            key, sep, value = line.partition("=")
            if sep and not line.lstrip().startswith("#"):
                if value.startswith("pon-aqui"):
                    line = f"{key}="  # los valores de ejemplo se dejan vacíos
                elif key == "JWT_SECRET" and not value:
                    line = f"JWT_SECRET={secrets.token_hex(32)}"  # sesión estable entre reinicios
            lines.append(line)
        env_file.write_text("\n".join(lines) + "\n", encoding="utf-8")
    values: dict[str, str] = {}
    for line in env_file.read_text(encoding="utf-8").splitlines():
        if line.strip() and not line.lstrip().startswith("#") and "=" in line:
            k, _, v = line.partition("=")
            values[k.strip()] = v.strip()
    return values


def report_config(env: dict[str, str]) -> None:
    app_id = env.get("ENABLE_APPLICATION_ID", "")
    pem = env.get("ENABLE_PRIVATE_KEY_PATH", "")
    if not app_id or app_id.startswith("pon-aqui"):
        warn("Enable Banking sin configurar: pon ENABLE_APPLICATION_ID en gastos/backend/.env (ver PUESTA_EN_MARCHA.md, fase 3).")
    elif not pem or not (BACKEND / pem).resolve().is_file():
        warn(f"No encuentro la clave privada de Enable Banking ({pem or 'ENABLE_PRIVATE_KEY_PATH vacío'}). "
             "Copia tu .pem a gastos/backend/ y pon su nombre en ENABLE_PRIVATE_KEY_PATH.")
    if not env.get("APP_PASSWORD"):
        warn("La app no tiene contraseña (APP_PASSWORD vacío). Ponle una antes de meter datos reales.")


# ---------------------------------------------------------------------------
# Arranque
# ---------------------------------------------------------------------------
def lan_ip() -> str:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))  # no envía nada: solo elige la interfaz de red
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


def wait_for(url: str, seconds: int = 180) -> bool:
    end = time.time() + seconds
    while time.time() < end:
        try:
            with urllib.request.urlopen(url, timeout=2):
                return True
        except Exception:
            time.sleep(1.5)
    return False


def start(procs: list[subprocess.Popen], open_url: str, wait_url: str) -> None:
    try:
        if wait_for(wait_url):
            say(f"Listo → {open_url}")
            webbrowser.open(open_url)
        else:
            warn("Tarda más de lo normal en arrancar; revisa los mensajes de arriba.")
        say("Pulsa Ctrl+C para pararlo todo.")
        while all(p.poll() is None for p in procs):
            time.sleep(1)
        warn("Uno de los procesos se ha parado; paro el resto.")
    except KeyboardInterrupt:
        print()
        say("Parando…")
    finally:
        for p in procs:
            if p.poll() is None:
                p.terminate()
        for p in procs:
            try:
                p.wait(timeout=10)
            except subprocess.TimeoutExpired:
                p.kill()


def main() -> None:
    ap = argparse.ArgumentParser(description="Arranca Mis Gastos")
    ap.add_argument("--movil", action="store_true", help="compila y sirve la app en tu red local para el móvil")
    ap.add_argument("--instalar", action="store_true", help="solo instala dependencias y crea el .env")
    args = ap.parse_args()

    npm = check_tools()
    install_backend()
    install_frontend(npm)
    env = ensure_env()
    report_config(env)
    if args.instalar:
        say("Todo instalado.")
        return

    if args.movil:
        say("Compilando la app…")
        run([npm, "run", "build"], FRONTEND)
        ip = lan_ip()
        say(f"En el móvil (misma wifi) abre:  http://{ip}:8000")
        redirect = f"http://{ip}:8000/conexion/callback"
        if env.get("ENABLE_REDIRECT_URL") != redirect:
            warn(f"Para conectar el banco desde el móvil, pon ENABLE_REDIRECT_URL={redirect} en el .env "
                 "y añade esa misma URL en tu aplicación de Enable Banking.")
        backend = subprocess.Popen(
            [str(VENV_PY), "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"], cwd=BACKEND)
        start([backend], "http://localhost:8000", "http://localhost:8000/api/health")
        return

    say("Arrancando backend (:8000) y frontend (:4200)…")
    backend = subprocess.Popen(
        [str(VENV_PY), "-m", "uvicorn", "app.main:app", "--reload", "--port", "8000"], cwd=BACKEND)
    frontend = subprocess.Popen([npm, "start", "--", "--port", "4200"], cwd=FRONTEND)
    start([backend, frontend], "http://localhost:4200", "http://localhost:4200")


if __name__ == "__main__":
    main()
