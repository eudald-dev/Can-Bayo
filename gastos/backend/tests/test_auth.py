"""Tests de autenticación. Todos los módulos comparten la misma instancia de
Settings (get_settings está cacheada), así que basta con modificar sus atributos.
"""

import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi.testclient import TestClient

from app.config import get_settings
from app.main import app


def test_app_abierta_sin_password(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "app_password", "")
    with TestClient(app) as c:
        assert c.get("/api/health").json()["auth_required"] is False
        assert c.get("/api/categories").status_code == 200


def test_app_protegida_con_password(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "app_password", "secreta")
    with TestClient(app) as c:
        # Sin token -> 401
        assert c.get("/api/categories").status_code == 401
        # Contraseña incorrecta -> 401
        assert c.post("/api/auth/login", json={"password": "no"}).status_code == 401
        # Contraseña correcta -> token
        tok = c.post("/api/auth/login", json={"password": "secreta"}).json()["token"]
        # Con token -> 200
        r = c.get("/api/categories", headers={"Authorization": f"Bearer {tok}"})
        assert r.status_code == 200
