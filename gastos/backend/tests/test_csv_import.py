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
