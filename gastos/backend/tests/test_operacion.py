"""Tests de lo necesario para el día a día: copias, migración, reconexión, app compilada."""

import os
import sqlite3
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker

from app import backup, categorization as cat, database as db, enablebanking as eb, sync
from app.config import get_settings


def test_copia_de_seguridad_y_rotacion(tmp_path, monkeypatch):
    src = tmp_path / "gastos.db"
    con = sqlite3.connect(src)
    con.execute("create table t (x int)"); con.execute("insert into t values (42)"); con.commit(); con.close()
    s = get_settings()
    monkeypatch.setattr(s, "database_url", f"sqlite:///{src}")
    monkeypatch.setattr(s, "backup_dir", str(tmp_path / "backups"))
    monkeypatch.setattr(s, "backup_keep", 2)
    out = backup.backup(force=True)
    assert out
    con = sqlite3.connect(out)
    try:  # cerrar siempre: en Windows un archivo abierto no se puede borrar al rotar
        assert con.execute("select x from t").fetchone() == (42,)
    finally:
        con.close()
    assert backup.backup(force=False) is None  # ya hay una de hace menos de 24 h
    for _ in range(3):
        backup.backup(force=True)
        import time; time.sleep(1.05)
    assert len(list((tmp_path / "backups").glob("gastos-*.db"))) == 2  # rota y guarda 2


def test_migracion_anade_columnas_nuevas(tmp_path, monkeypatch):
    # Base de datos "antigua": la tabla categories sin la columna is_system.
    path = tmp_path / "vieja.db"
    con = sqlite3.connect(path)
    con.execute("create table categories (id integer primary key, name varchar, emoji varchar, color varchar, kind varchar)")
    con.execute("insert into categories (name, emoji, color, kind) values ('Vieja', '', '#000', 'gasto')")
    con.commit(); con.close()
    engine = create_engine(f"sqlite:///{path}")
    monkeypatch.setattr(db, "engine", engine)
    db.Base.metadata.create_all(engine)
    added = db._ensure_columns()
    assert "categories.is_system" in added
    cols = {c["name"] for c in inspect(engine).get_columns("categories")}
    assert "is_system" in cols
    with engine.connect() as c:  # los datos siguen ahí, con el valor por defecto
        assert c.execute(text("select name, is_system from categories")).fetchone() == ("Vieja", 0)
    assert db._ensure_columns() == []  # idempotente


def _mem():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    db.Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine)()
    cat.seed_categories_and_rules(s)
    return s


def test_reconectar_banco_no_duplica_movimientos(monkeypatch):
    s = _mem()
    # Conexión antigua con un movimiento ya descargado
    s.add(db.Requisition(id="old", reference="eb:old", institution_id="Sabadell"))
    s.add(db.Account(id="uid-viejo", requisition_id="old", iban="ES11"))
    s.add(db.Transaction(account_id="uid-viejo", external_id="T1", amount=-10.0, status="pendiente"))
    s.commit()
    # La nueva sesión devuelve la misma cuenta con otro uid
    monkeypatch.setattr(eb.client, "create_session", lambda code: {
        "session_id": "new", "aspsp": {"name": "Sabadell", "country": "ES"},
        "accounts": [{"uid": "uid-nuevo", "account_id": {"iban": "ES11"}, "name": "Cuenta", "currency": "EUR"}]})
    accounts = eb.register_session_accounts(s, "code")
    assert [a.id for a in accounts] == ["uid-nuevo"]
    assert s.get(db.Account, "uid-viejo") is None
    t = s.query(db.Transaction).filter_by(external_id="T1").one()
    assert t.account_id == "uid-nuevo"
    # Al sincronizar, el mismo movimiento no entra dos veces
    monkeypatch.setattr(eb.client, "get_transactions", lambda uid, d, c=None, s=None: {"transactions": [
        {"entry_reference": "T1", "transaction_amount": {"amount": "10", "currency": "EUR"}, "credit_debit_indicator": "DBIT"}]})
    monkeypatch.setattr(eb.client, "get_account_balances", lambda uid: {"balances": []})
    assert eb.sync_account(s, accounts[0]) == 0


def test_bolsillos_de_revolut_con_el_mismo_iban_son_cuentas_distintas(monkeypatch):
    """RN-012: Revolut da el mismo IBAN a sus bolsillos. Antes, la fusión por IBAN borraba la
    cuenta en euros al registrar la de florines."""
    s = _mem()
    monkeypatch.setattr(eb.client, "create_session", lambda code: {
        "session_id": "rev", "aspsp": {"name": "Revolut", "country": "ES"},
        "accounts": [
            {"uid": "uid-eur", "account_id": {"iban": "LT00REV"}, "name": "Principal", "currency": "EUR"},
            {"uid": "uid-huf", "account_id": {"iban": "LT00REV"}, "name": "Florines", "currency": "HUF"},
        ]})
    accounts = eb.register_session_accounts(s, "code")
    assert sorted((a.id, a.currency) for a in accounts) == [("uid-eur", "EUR"), ("uid-huf", "HUF")]
    assert s.get(db.Account, "uid-eur") is not None and s.get(db.Account, "uid-huf") is not None


def test_reconectar_solo_fusiona_la_misma_moneda(monkeypatch):
    s = _mem()
    s.add(db.Requisition(id="old", reference="eb:old", institution_id="Revolut"))
    s.add(db.Account(id="viejo-eur", requisition_id="old", iban="LT00REV", currency="EUR"))
    s.add(db.Account(id="viejo-huf", requisition_id="old", iban="LT00REV", currency="HUF"))
    s.add(db.Transaction(account_id="viejo-eur", external_id="E1", amount=-3.0, status="pendiente"))
    s.add(db.Transaction(account_id="viejo-huf", external_id="H1", amount=-500.0, currency="HUF", status="pendiente"))
    s.commit()
    monkeypatch.setattr(eb.client, "create_session", lambda code: {
        "session_id": "new", "aspsp": {"name": "Revolut", "country": "ES"},
        "accounts": [{"uid": "nuevo-eur", "account_id": {"iban": "LT00REV"}, "name": "Principal", "currency": "EUR"}]})
    eb.register_session_accounts(s, "code")
    assert s.get(db.Account, "viejo-eur") is None  # misma moneda: se fusiona
    assert s.query(db.Transaction).filter_by(external_id="E1").one().account_id == "nuevo-eur"
    assert s.get(db.Account, "viejo-huf") is not None  # otro bolsillo: se queda
    assert s.query(db.Transaction).filter_by(external_id="H1").one().account_id == "viejo-huf"


def test_la_sincronizacion_recupera_las_cuentas_que_faltan(monkeypatch):
    from datetime import datetime, timedelta, timezone

    s = _mem()
    s.add(db.Requisition(id="rev", reference="eb:rev", institution_id="Revolut", institution_name="Revolut",
                         expires_at=datetime.now(timezone.utc) + timedelta(days=80)))
    s.add(db.Account(id="uid-huf", requisition_id="rev", iban="LT00REV", currency="HUF"))
    s.commit()
    st = get_settings()
    monkeypatch.setattr(st, "enable_application_id", "11111111-2222-3333-4444-555555555555")
    monkeypatch.setattr(st, "enable_private_key", "clave-falsa")  # «configurado»; todo lo demás va simulado
    monkeypatch.setattr(eb.client, "get_session", lambda sid: {"status": "AUTHORIZED", "accounts": ["uid-huf", "uid-eur"]})
    monkeypatch.setattr(eb.client, "get_account_details", lambda uid: {
        "uid": uid, "account_id": {"iban": "LT00REV"}, "name": "Principal", "currency": "EUR"})
    monkeypatch.setattr(eb.client, "get_transactions", lambda uid, d, c=None, strategy=None: {"transactions": (
        [_txn("R1", -4.5, desc="Super")] if uid == "uid-eur" else [])})
    monkeypatch.setattr(eb.client, "get_account_balances", lambda uid: {"balances": [
        {"balance_type": "ITAV", "balance_amount": {"amount": "35.25" if uid == "uid-eur" else "0", "currency": "EUR"}}]})
    r = sync.sync_all(s)
    assert r["recuperadas"] == 1 and r["errores"] == []
    eur = s.get(db.Account, "uid-eur")
    assert (eur.currency, eur.requisition_id, eur.balance) == ("EUR", "rev", 35.25)
    assert s.query(db.Transaction).filter_by(account_id="uid-eur").count() == 1
    assert sync.sync_all(s)["recuperadas"] == 0  # la segunda vez ya no falta nada


def test_sincronizacion_automatica_y_copia(tmp_path, monkeypatch):
    calls = []
    st = get_settings()
    pem = tmp_path / "k.pem"
    pem.write_text("x")
    monkeypatch.setattr(st, "enable_application_id", "x")
    monkeypatch.setattr(st, "enable_private_key_path", str(pem))
    monkeypatch.setattr(st, "auto_sync_hours", 4)
    monkeypatch.setattr(sync, "sync_all", lambda session: calls.append(1) or {"nuevos": 0, "errores": []})
    monkeypatch.setattr(sync.backup, "backup", lambda force=False: None)
    monkeypatch.setattr(sync, "_last_sync", 0.0)
    assert "sync" in sync.run_due_tasks(now=10_000_000)
    assert "sync" not in sync.run_due_tasks(now=10_000_000 + 3600)  # aún no tocan 4 h
    assert "sync" in sync.run_due_tasks(now=10_000_000 + 4 * 3600)
    assert len(calls) == 2


def test_backend_sirve_la_app_compilada(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import app

    dist = tmp_path / "browser"
    dist.mkdir()
    (dist / "index.html").write_text("<app-root></app-root>")
    (dist / "main-ABCD1234.js").write_text("console.log(1)")
    st = get_settings()
    monkeypatch.setattr(st, "frontend_dist", str(dist))
    monkeypatch.setattr(st, "app_password", "")
    with TestClient(app) as c:
        assert "app-root" in c.get("/").text
        assert "app-root" in c.get("/pendientes").text  # rutas de la app → index.html
        r = c.get("/main-ABCD1234.js")
        assert "console.log" in r.text and "immutable" in r.headers["cache-control"]
        assert c.get("/api/no-existe").status_code == 404  # la API no cae en la app
        assert c.get("/api/health").json()["app_compilada"] is True
        assert c.get("/../../etc/passwd").status_code in (200, 404)  # nunca sirve fuera de dist
        assert "root:" not in c.get("/..%2F..%2Fetc%2Fpasswd").text


def test_valores_de_ejemplo_no_cuentan_como_configurado(tmp_path, monkeypatch):
    st = get_settings()
    pem = tmp_path / "k.pem"
    pem.write_text("x")
    monkeypatch.setattr(st, "enable_application_id", "pon-aqui-tu-application-id")
    monkeypatch.setattr(st, "enable_private_key_path", str(pem))
    assert st.enable_configured is False
    monkeypatch.setattr(st, "enable_application_id", "bf2aeec4")
    assert st.enable_configured is True
    monkeypatch.setattr(st, "enable_private_key_path", str(tmp_path / "no-existe.pem"))
    assert st.enable_configured is False  # sin el .pem no está configurado


def _eb_account(s, last_synced=None):
    s.add(db.Requisition(id="r1", reference="eb:r1", institution_id="Revolut"))
    acc = db.Account(id="u1", requisition_id="r1", iban="ES99", last_synced_at=last_synced)
    s.add(acc)
    s.commit()
    return acc


def _txn(ref, amount, status="BOOK", day=None, desc="Café"):
    from datetime import date

    day = day or date.today().isoformat()  # relativa a hoy: la sync solo repasa los últimos días
    t = {"transaction_amount": {"amount": str(abs(amount)), "currency": "EUR"},
         "credit_debit_indicator": "DBIT" if amount < 0 else "CRDT", "status": status,
         "booking_date": day, "remittance_information": [desc]}
    if ref:
        t["entry_reference"] = ref
    return t


def test_primera_descarga_pide_todo_el_historial_y_las_siguientes_solo_lo_nuevo(monkeypatch):
    from datetime import date, datetime, timedelta, timezone
    s = _mem()
    acc = _eb_account(s)
    calls = []
    monkeypatch.setattr(eb.client, "get_account_balances", lambda uid: {"balances": []})
    monkeypatch.setattr(eb.client, "get_transactions",
                        lambda uid, d, c=None, strategy=None: calls.append((d, strategy)) or {"transactions": []})
    eb.sync_account(s, acc)
    assert calls[-1][1] == "longest"
    assert calls[-1][0] <= date.today() - timedelta(days=700)
    eb.sync_account(s, acc)  # ya sincronizada: incremental
    assert calls[-1][1] is None
    assert calls[-1][0] >= date.today() - timedelta(days=11)


def test_paginas_vacias_con_continuation_key_se_siguen(monkeypatch):
    s = _mem()
    acc = _eb_account(s)
    pages = {None: {"transactions": [], "continuation_key": "k1"},
             "k1": {"transactions": [_txn("A", -3)], "continuation_key": None}}
    monkeypatch.setattr(eb.client, "get_account_balances", lambda uid: {"balances": []})
    monkeypatch.setattr(eb.client, "get_transactions", lambda uid, d, c=None, strategy=None: pages[c])
    assert eb.sync_account(s, acc) == 1


def test_movimientos_repetidos_y_cargos_en_curso_que_se_confirman(monkeypatch):
    from datetime import datetime, timezone
    s = _mem()
    acc = _eb_account(s)
    monkeypatch.setattr(eb.client, "get_account_balances", lambda uid: {"balances": []})
    # 1.ª descarga: dos cafés idénticos sin id (en curso) y un id del banco repetido en la página
    first = [_txn(None, -1.5, "PDNG"), _txn(None, -1.5, "PDNG"), _txn("B", -9), _txn("B", -9)]
    monkeypatch.setattr(eb.client, "get_transactions", lambda uid, d, c=None, strategy=None: {"transactions": first})
    assert eb.sync_account(s, acc) == 3  # no falla (antes: UNIQUE constraint) y no pierde el 2.º café
    # 2.ª descarga: el banco confirma los cafés con id propio; los «en curso» desaparecen
    second = [_txn("C1", -1.5), _txn("C2", -1.5), _txn("B", -9)]
    monkeypatch.setattr(eb.client, "get_transactions", lambda uid, d, c=None, strategy=None: {"transactions": second})
    eb.sync_account(s, acc)
    rows = s.query(db.Transaction).filter_by(account_id="u1").all()
    assert sorted(t.external_id for t in rows) == ["B", "C1", "C2"]


def test_sync_manual_no_gasta_el_cupo_si_se_hizo_hace_poco(monkeypatch):
    from datetime import datetime, timedelta, timezone
    s = _mem()
    _eb_account(s, last_synced=datetime.now(timezone.utc) - timedelta(minutes=5))
    monkeypatch.setattr(eb.client, "get_transactions", lambda *a, **k: (_ for _ in ()).throw(AssertionError("no debía llamar")))
    r = sync.sync_all(s, min_minutes=30)
    assert r["omitidas"] == 1 and r["errores"] == []
