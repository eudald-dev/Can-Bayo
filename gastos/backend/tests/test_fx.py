"""Todo en euros (RN-010): cambios del BCE y sumas con `amount_eur`. Sin red: el BCE va simulado."""

import os
import sys
from datetime import date

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import categorization as cat
from app import database as db
from app import fx, stats

XML = """<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
  <Cube>
    <Cube time="2025-12-19"><Cube currency="USD" rate="1.04"/><Cube currency="HUF" rate="385.82"/></Cube>
    <Cube time="2025-12-18"><Cube currency="USD" rate="1.05"/><Cube currency="HUF" rate="386.10"/></Cube>
  </Cube>
</gesmes:Envelope>"""
CSV = "Date,USD,HUF,XYZ,\n2025-12-19,1.04,385.82,N/A,\n2025-12-22,1.03,387.00,N/A,\n"


def make_session():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    db.Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine)()
    cat.seed_categories_and_rules(s)
    s.add(db.Requisition(id="r", reference="eb:r", institution_id="Revolut"))
    s.add(db.Account(id="eur", requisition_id="r", currency="EUR"))
    s.add(db.Account(id="huf", requisition_id="r", currency="HUF"))
    s.commit()
    return s


def add(s, ext, acc, d, amount, currency="EUR", cat_name=None):
    cid = s.query(db.Category).filter_by(name=cat_name).one().id if cat_name else None
    s.add(db.Transaction(account_id=acc, external_id=ext, booking_date=d, amount=amount, currency=currency,
                         description="x", category_id=cid, status="auto" if cid else "pendiente"))
    s.commit()


def test_lee_los_ficheros_del_bce():
    x = fx.parse_ecb_xml(XML)
    assert x["HUF"] == {date(2025, 12, 19): 385.82, date(2025, 12, 18): 386.10}
    c = fx.parse_ecb_csv(CSV)
    assert c["HUF"][date(2025, 12, 22)] == 387.0 and "XYZ" not in c  # «N/A» no es un cambio


def test_cambio_del_dia_o_del_ultimo_anterior():
    s = make_session()
    fx.store_rates(s, "HUF", fx.parse_ecb_xml(XML)["HUF"])
    assert fx.rate_on(s, "HUF", date(2025, 12, 19)) == 385.82
    assert fx.rate_on(s, "HUF", date(2025, 12, 21)) == 385.82  # domingo: el del viernes
    assert fx.rate_on(s, "HUF", date(2026, 1, 15)) is None  # más de 10 días después: no vale
    assert fx.rate_on(s, "EUR", date(2025, 12, 21)) == 1.0


def test_rellena_los_euros_y_deja_sin_cambio_lo_que_no_tiene():
    s = make_session()
    add(s, "e1", "eur", date(2025, 12, 19), -10.0)
    add(s, "h1", "huf", date(2025, 12, 19), -2560.0, "HUF")
    add(s, "h2", "huf", date(2024, 1, 3), -1000.0, "HUF")  # sin cambio publicado para esa fecha
    calls = []

    def fake_fetch(full):
        calls.append(full)
        return fx.parse_ecb_xml(XML)

    r = fx.fill_amount_eur(s, today=date(2025, 12, 22), fetcher=fake_fetch)
    assert r == {"rellenados": 2, "sin_cambio": 1}
    got = {t.external_id: t.amount_eur for t in s.query(db.Transaction)}
    assert got == {"e1": -10.0, "h1": round(-2560 / 385.82, 2), "h2": None}
    assert calls == [True]  # lo que falta es antiguo: histórico completo
    fx.fill_amount_eur(s, today=date(2025, 12, 22), fetcher=fake_fetch)
    assert calls == [True]  # como mucho una descarga al día por moneda


def test_un_fallo_de_red_no_rompe_nada():
    s = make_session()
    add(s, "h1", "huf", date(2025, 12, 19), -2560.0, "HUF")

    def caido(full):
        raise OSError("sin red")

    assert fx.fill_amount_eur(s, today=date(2025, 12, 22), fetcher=caido) == {"rellenados": 0, "sin_cambio": 1}


def test_las_sumas_van_en_euros():
    """Los florines no se suman como euros: 2.560 HUF son unos 6,64 €, no 2.560 €."""
    s = make_session()
    fx.store_rates(s, "HUF", fx.parse_ecb_xml(XML)["HUF"])
    add(s, "e1", "eur", date(2025, 12, 19), -10.0, cat_name="Supermercado")
    add(s, "h1", "huf", date(2025, 12, 19), -2560.0, "HUF", cat_name="Supermercado")
    add(s, "h2", "huf", date(2024, 1, 3), -1000.0, "HUF", cat_name="Supermercado")  # sin cambio: fuera
    fx.fill_amount_eur(s, today=date(2025, 12, 22), fetcher=lambda full: {})
    gastos, _ = stats.split(stats.transactions(s))
    assert gastos[0]["total"] == round(10 + 2560 / 385.82, 2)
    m = stats.matrix(s, meses=1, today=date(2025, 12, 22))
    assert m["totales"][0]["gastos"] == round(10 + 2560 / 385.82, 2)
    assert fx.to_eur(s, 3858.2, "HUF", date(2025, 12, 19)) == 10.0
