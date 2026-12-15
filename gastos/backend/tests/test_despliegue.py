"""Lo necesario para publicar la app (Vercel + Supabase): configuración, seguridad, cron y migración."""

import os
import sys
from datetime import date

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select

import migrate_to_postgres as mig
from app import auth, push
from app import database as db
from app import enablebanking as eb
from app.config import Settings, get_settings
from app.main import app


def test_la_url_de_supabase_se_adapta_al_driver():
    s = Settings(database_url="postgresql://postgres.abc:pw@aws-0-eu.pooler.supabase.com:6543/postgres")
    assert s.sqlalchemy_url == "postgresql+psycopg://postgres.abc:pw@aws-0-eu.pooler.supabase.com:6543/postgres"
    assert Settings(database_url="postgres://u:p@h/db").sqlalchemy_url == "postgresql+psycopg://u:p@h/db"
    assert Settings(database_url="sqlite:///./gastos.db").sqlalchemy_url == "sqlite:///./gastos.db"
    assert Settings(database_url="postgresql://u:p@h/db").is_postgres
    assert not Settings(database_url="sqlite:///./x.db").is_postgres


def test_motor_postgres_sin_sentencias_preparadas():
    eng = db.make_engine("postgresql+psycopg://u:p@localhost:6543/postgres")  # no conecta hasta usarlo
    assert eng.dialect.name == "postgresql"
    assert eng.pool.size() == 2


def test_clave_de_enable_banking_desde_variable_de_entorno(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "enable_application_id", "11111111-2222-3333-4444-555555555555")
    monkeypatch.setattr(s, "enable_private_key_path", "")
    monkeypatch.setattr(s, "enable_private_key", "")
    assert not s.enable_configured
    monkeypatch.setattr(s, "enable_private_key", "-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----")
    assert s.enable_configured
    client = eb.EnableBankingClient()
    assert client._load_key() == "-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----"


def test_sin_contrasena_la_app_publicada_no_sirve_datos(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "app_password", "")
    monkeypatch.setattr(s, "vercel", "1")
    with TestClient(app) as c:
        assert c.get("/api/categories").status_code == 503
        assert c.get("/api/auth/status").json() == {"auth_required": True}
        assert c.post("/api/auth/login", json={"password": "x"}).status_code == 503
    monkeypatch.setattr(s, "vercel", "")  # en local sigue abierta
    with TestClient(app) as c:
        assert c.get("/api/categories").status_code == 200


def test_el_secreto_de_sesion_es_estable_y_cambia_con_la_contrasena(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "jwt_secret", "")
    monkeypatch.setattr(s, "app_password", "una-contrasena-larga")
    token = auth.create_token()
    assert auth._decode(token)["sub"] == "owner"  # mismo proceso/otra instancia: mismo secreto
    monkeypatch.setattr(s, "app_password", "otra-distinta")
    with pytest.raises(Exception):
        auth._decode(token)  # cambiar la contraseña cierra las sesiones


def test_la_fuerza_bruta_se_frena_por_ip(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "app_password", "correcta-y-larga")
    monkeypatch.setattr(auth.time, "sleep", lambda _: None)
    with TestClient(app) as c:
        h = {"x-forwarded-for": "203.0.113.9"}
        for _ in range(auth.MAX_FAILS):
            assert c.post("/api/auth/login", json={"password": "mal"}, headers=h).status_code == 401
        r = c.post("/api/auth/login", json={"password": "correcta-y-larga"}, headers=h)
        assert r.status_code == 429  # bloqueada incluso con la contraseña buena
        other = {"x-forwarded-for": "198.51.100.7"}  # otra IP no se ve afectada
        assert c.post("/api/auth/login", json={"password": "correcta-y-larga"}, headers=other).status_code == 200


def test_cron_solo_existe_con_secreto_y_exige_el_bearer(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "app_password", "")
    monkeypatch.setattr(s, "cron_secret", "")
    with TestClient(app) as c:
        assert c.get("/api/cron/sync").status_code == 404  # sin CRON_SECRET no existe
        monkeypatch.setattr(s, "cron_secret", "secreto-del-cron")
        assert c.get("/api/cron/sync").status_code == 401
        assert c.get("/api/cron/sync", headers={"Authorization": "Bearer otro"}).status_code == 401
        r = c.get("/api/cron/sync", headers={"Authorization": "Bearer secreto-del-cron"})
        assert r.status_code == 200 and r.json()["ok"] is True


def test_la_clave_vapid_vive_en_la_base_de_datos_y_no_cambia():
    db.init_db()
    with db.SessionLocal() as s:
        s.query(db.Setting).filter_by(key=push.VAPID_SETTING).delete()
        s.commit()
    push._vapid_cache = None
    first = push.public_key()
    push._vapid_cache = None  # «otra instancia» tras un arranque en frío
    assert push.public_key() == first
    with db.SessionLocal() as s:
        assert s.get(db.Setting, push.VAPID_SETTING).value.startswith("-----BEGIN PRIVATE KEY-----")


# ---------------------------------------------------------------------------
# Migración SQLite → Postgres (aquí, entre dos SQLite: la lógica de copia es la misma)
# ---------------------------------------------------------------------------
def _fake_source(url):
    eng = create_engine(url)
    db.Base.metadata.create_all(eng)
    with eng.begin() as c:
        c.execute(db.Requisition.__table__.insert(), [{"id": "r1", "reference": "r", "institution_id": "x"}])
        c.execute(db.Account.__table__.insert(), [{"id": "a1", "requisition_id": "r1"}])
        c.execute(db.Category.__table__.insert(), [
            {"id": 7, "name": "Comida", "emoji": "🍽️", "color": "#fff", "kind": "gasto", "is_system": True,
             "budget_mode": "eur", "budget_value": 200.0}])
        c.execute(db.Rule.__table__.insert(), [{"id": 3, "pattern": "bar", "category_id": 7, "is_learned": True}])
        c.execute(db.Transaction.__table__.insert(), [
            {"id": 41, "account_id": "a1", "external_id": "e1", "booking_date": date(2026, 12, 1),
             "amount": -12.5, "description": "d1", "category_id": 7, "status": "manual"},
            {"id": 42, "account_id": "a1", "external_id": "e2", "booking_date": date(2026, 12, 2),
             "amount": 30.0, "description": "d2", "category_id": None, "status": "pendiente"}])
        c.execute(db.Setting.__table__.insert(), [
            {"key": "presupuesto_base", "value": "2000"}, {"key": push.VAPID_SETTING, "value": "secreta"}])
        c.execute(db.PushSubscription.__table__.insert(), [{"endpoint": "https://x", "p256dh": "a", "auth": "b"}])
        c.execute(db.LoginAttempt.__table__.insert(), [{"ip": "1.2.3.4"}])
    return eng


def test_la_migracion_copia_ids_y_ajustes_pero_no_lo_temporal(tmp_path):
    src = _fake_source(f"sqlite:///{(tmp_path / 'origen.db').as_posix()}")
    dst = create_engine(f"sqlite:///{(tmp_path / 'destino.db').as_posix()}")
    copied = mig.copy_all(src, dst)
    assert copied["transactions"] == 2 and copied["categories"] == 1 and copied["rules"] == 1
    assert "push_subscriptions" not in copied and "login_attempts" not in copied
    assert mig.total_amount(dst) == mig.total_amount(src) == 17.5
    with dst.connect() as c:
        ids = [r[0] for r in c.execute(select(db.Transaction.__table__.c.id).order_by("id"))]
        assert ids == [41, 42]  # los ids se conservan
        cat = c.execute(select(db.Category.__table__)).one()
        assert (cat.id, cat.is_system, cat.budget_mode, cat.budget_value) == (7, True, "eur", 200.0)
        keys = [r[0] for r in c.execute(select(db.Setting.__table__.c.key))]
        assert keys == ["presupuesto_base"]  # la clave VAPID local no viaja
    # No pisa lo que ya hay, salvo que se pida
    with pytest.raises(SystemExit):
        mig.copy_all(src, dst)
    assert mig.copy_all(src, dst, replace=True)["transactions"] == 2
    assert mig.counts(dst)["transactions"] == 2


def test_en_vercel_sin_supabase_se_explica_en_vez_de_fallar(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "vercel", "1")
    monkeypatch.setattr(s, "app_password", "correcta-y-larga")
    monkeypatch.setattr(s, "database_url", "sqlite:///./gastos.db")
    with TestClient(app) as c:
        r = c.get("/api/categories")
        assert r.status_code == 503 and "DATABASE_URL" in r.json()["detail"]
        h = c.get("/api/health")
        assert h.status_code == 200
        assert any("DATABASE_URL" in p for p in h.json()["pendiente_configurar"])
        assert c.get("/api/auth/status").status_code == 200


def test_la_vuelta_del_banco_se_deduce_del_dominio_de_vercel():
    base = {"enable_redirect_url": "http://localhost:4200/conexion/callback"}
    vercel = Settings(vercel="1", vercel_project_production_url="mis-gastos.vercel.app", **base)
    assert vercel.bank_redirect_url == "https://mis-gastos.vercel.app/conexion/callback"
    propia = Settings(vercel="1", vercel_project_production_url="mis-gastos.vercel.app",
                      enable_redirect_url="https://gastos.midominio.es/conexion/callback")
    assert propia.bank_redirect_url == "https://gastos.midominio.es/conexion/callback"
    local = Settings(vercel="", vercel_project_production_url="", **base)
    assert local.bank_redirect_url == "http://localhost:4200/conexion/callback"
    assert local.config_problems == []


def test_lista_de_lo_que_falta_en_vercel():
    s = Settings(vercel="1", database_url="postgresql://u:p@h:6543/postgres", app_password="x" * 16,
                 cron_secret="c", enable_application_id="11111111-2222-3333-4444-555555555555",
                 enable_private_key="-----BEGIN PRIVATE KEY-----", vercel_project_production_url="a.vercel.app",
                 enable_redirect_url="http://localhost:4200/conexion/callback")
    assert s.config_problems == []
    sin_cron = Settings(vercel="1", database_url="postgresql://u:p@h/db", cron_secret="")
    assert any("CRON_SECRET" in p for p in sin_cron.config_problems)


def test_vercelignore_no_sube_secretos_ni_datos():
    """Vercel sube todo lo que no esté en .vercelignore (no mira .gitignore)."""
    path = os.path.join(os.path.dirname(__file__), "..", "..", ".vercelignore")
    rules = {line.strip() for line in open(path, encoding="utf-8") if line.strip() and not line.startswith("#")}
    for must in ("**/.env", "**/*.pem", "**/*.db", "backend/backups/"):
        assert must in rules, must
