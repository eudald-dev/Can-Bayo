"""Tests del parser e importación de CSV."""

import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app import csv_import

REVOLUT = b"""Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance
CARD_PAYMENT,Current,2026-11-20 10:30:00,2026-11-20 12:00:00,Mercadona,-42.15,0.00,EUR,COMPLETED,1200.00
TOPUP,Current,2026-11-19 08:00:00,2026-11-19 08:00:00,Payment,1850.00,0.00,EUR,COMPLETED,1242.15
"""

SABADELL = b"""Extracto
Cuenta;ES00
Fecha;Fecha valor;Concepto;Importe;Saldo
26/11/2026;26/11/2026;COMPRA MERCADONA SA;-42,15;1.200,00
24/11/2026;24/11/2026;TRANSFERENCIA NOMINA;1.850,00;1.292,05
"""


def test_parse_amount_europeo_y_anglo():
    assert csv_import.parse_amount("-42,15") == -42.15
    assert csv_import.parse_amount("1.850,00") == 1850.0
    assert csv_import.parse_amount("-42.15") == -42.15
    assert csv_import.parse_amount("1,850.00") == 1850.0
    assert csv_import.parse_amount("") is None


def test_parse_fecha_varios_formatos():
    assert str(csv_import.parse_date("26/11/2026")) == "2026-11-26"
    assert str(csv_import.parse_date("2026-11-20 10:30:00")) == "2026-11-20"


def test_parse_revolut():
    r = csv_import.parse_csv(REVOLUT)
    assert r.errors == []
    assert len(r.rows) == 2
    assert r.rows[0].amount == -42.15
    assert r.rows[0].description == "Mercadona"


def test_parse_sabadell_con_preambulo_y_puntoycoma():
    r = csv_import.parse_csv(SABADELL)
    assert r.errors == []
    assert len(r.rows) == 2
    assert r.rows[0].amount == -42.15
    assert r.rows[1].amount == 1850.0


REVOLUT_ES = """Tipo,Producto,Fecha de inicio,Fecha de finalización,Descripción,Importe,Comisión,Divisa,State,Saldo
Pago con tarjeta,Actual,2026-11-20 10:30:00,2026-11-20 12:00:00,Cafetería,-1.50,0.00,EUR,COMPLETADO,98.50
Pago con tarjeta,Actual,2026-11-20 16:10:00,2026-11-20 17:00:00,Cafetería,-1.50,0.00,EUR,COMPLETADO,97.00
Cambio,Actual,2026-11-21 09:00:00,2026-11-21 09:00:00,Cambio a USD,-10.00,0.50,EUR,COMPLETADO,86.50
Pago con tarjeta,Actual,2026-11-22 09:00:00,,Tienda,-20.00,0.00,EUR,REVERTIDO,
""".encode("utf-8")


def test_revolut_es_comision_y_revertidos():
    r = csv_import.parse_csv(REVOLUT_ES)
    assert r.errors == []
    assert [x.amount for x in r.rows] == [-1.5, -1.5, -10.5]  # comisión sumada, revertido fuera


def test_movimientos_identicos_en_el_mismo_extracto():
    """Dos cafés iguales el mismo día son dos movimientos: ids distintos y estables."""
    from app.routers.import_router import _external_id, external_ids

    rows = csv_import.parse_csv(REVOLUT_ES).rows
    ids = external_ids("Revolut", rows)
    assert len(set(ids)) == len(ids)
    assert ids == external_ids("Revolut", rows)  # reimportar da los mismos (detecta duplicados)
    assert ids[0] == _external_id("Revolut", rows[0])  # la 1.ª aparición conserva el id de siempre


def test_importar_csv_con_filas_repetidas_y_reimportar(tmp_path, monkeypatch):
    """Antes fallaba con 500 (UNIQUE constraint) en extractos con filas idénticas."""
    from fastapi.testclient import TestClient
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    from app import categorization as cat, database as db
    from app.deps import get_db
    from app.main import app

    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    db.Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, autoflush=False)
    with Session() as s:
        cat.seed_categories_and_rules(s)

    def override():
        s = Session()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = override
    try:
        c = TestClient(app)
        files = {"file": ("revolut.csv", REVOLUT_ES, "text/csv")}
        r1 = c.post("/api/import/csv", data={"source": "Revolut"}, files=files)
        assert r1.status_code == 200, r1.text
        assert r1.json()["importados"] == 3 and r1.json()["duplicados"] == 0
        r2 = c.post("/api/import/csv", data={"source": "Revolut"}, files=files)
        assert r2.json()["importados"] == 0 and r2.json()["duplicados"] == 3
    finally:
        app.dependency_overrides.clear()


# Sabadell en Excel: preámbulo, fechas «F. Operativa»/«F. Valor» e importes numéricos.
SABADELL_XLS_ROWS = [
    ["Consulta de movimientos", "", "", "", "", "", ""],
    ["Cuenta: ", "ES00 0000", "", "", "", "", ""],
    ["", "", "", "", "", "", ""],
    ["F. Operativa", "Concepto", "F. Valor", "Importe", "Saldo", "Referencia 1", "Referencia 2"],
    ["09/12/2026", "COMPRA TARJ. MERCADONA", "09/12/2026", "-42.15", "1200", "", "REF"],
    ["08/12/2026", "TRANSFERENCIA NOMINA", "08/12/2026", "1850", "1242.15", "", ""],
]


def test_sabadell_xls_se_lee_como_un_csv(monkeypatch):
    monkeypatch.setattr(csv_import, "xls_rows", lambda content: SABADELL_XLS_ROWS)
    r = csv_import.parse_file(csv_import.OLE2_MAGIC + b"resto", "extracto.xls")
    assert r.errors == []
    assert [(str(x.booking_date), x.amount) for x in r.rows] == [("2026-12-09", -42.15), ("2026-12-08", 1850.0)]
    assert r.rows[0].description == "COMPRA TARJ. MERCADONA"


def test_xlsx_da_un_mensaje_util():
    r = csv_import.parse_file(csv_import.ZIP_MAGIC + b"resto", "extracto.xlsx")
    assert r.rows == [] and "xlsx" in r.errors[0]
