"""Cifras por categoría y mes, revisadas (T-023, RNF-012): las mismas en todas las pantallas, y
una nómina nunca es un traspaso. Datos inventados (RN-008)."""

import os
import sys
from datetime import date

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import budgets
from app import categorization as cat
from app import database as db
from app import enablebanking as eb
from app import fx, stats
from app.config import get_settings
from app.routers import dashboard as dash_router


@pytest.fixture(autouse=True)
def titular(monkeypatch):
    monkeypatch.setattr(get_settings(), "owner_names", "ana")  # la titular inventada


def make_session():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    db.Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine)()
    cat.seed_categories_and_rules(s)
    s.add(db.Requisition(id="r", reference="eb:r", institution_id="Banco"))
    s.add(db.Account(id="a", requisition_id="r"))
    s.add(db.Account(id="h", requisition_id="r", currency="HUF"))
    s.commit()
    return s


def cid(s, name):
    return s.query(db.Category).filter_by(name=name).one().id


# ---------------------------------------------------------------------------
# Traspasos «a tu nombre»
# ---------------------------------------------------------------------------
def test_una_nomina_con_tu_nombre_como_receptor_no_es_traspaso():
    s = make_session()
    nomina = cat.classify(s, "NOMINA DE EMPRESA EJEMPLO SA", "ANA EJEMPLO", 2100.0)
    assert nomina == cid(s, "Nómina / Ingresos")
    own = cid(s, "Entre mis cuentas")
    assert cat.classify(s, "ABONO TRANSFERENCIA DE Ana Ejemplo", "", 10.0) == own  # tu nombre en el concepto
    assert cat.classify(s, "TRANSFERENCIA A CUENTA", "ANA EJEMPLO", -50.0) == own  # sale hacia otra cuenta tuya
    assert cat.classify(s, "COMPRA TARJ. 1234XXXXXXXX9999 TIENDA-CIUDAD", "ANA EJEMPLO", -5.0) != own


def test_la_contraparte_de_un_ingreso_es_quien_paga_nunca_tu():
    raw = {"transaction_amount": {"amount": "2100", "currency": "EUR"}, "credit_debit_indicator": "CRDT",
           "booking_date": "2026-11-27", "remittance_information": ["NOMINA DE EMPRESA EJEMPLO SA"],
           "creditor": {"name": "ANA EJEMPLO"}}
    assert eb._map_transaction(raw)["counterparty"] == ""
    raw["debtor"] = {"name": "EMPRESA EJEMPLO SA"}
    assert eb._map_transaction(raw)["counterparty"] == "EMPRESA EJEMPLO SA"


def test_reclasificar_corrige_las_nominas_guardadas_como_traspaso():
    s = make_session()
    own = cid(s, "Entre mis cuentas")
    s.add(db.Transaction(account_id="a", external_id="n1", booking_date=date(2025, 3, 27), amount=2100.0,
                         description="NOMINA DE EMPRESA EJEMPLO SA", counterparty="ANA EJEMPLO",
                         category_id=own, status="auto"))
    s.add(db.Transaction(account_id="a", external_id="m1", booking_date=date(2025, 3, 28), amount=2100.0,
                         description="NOMINA DE EMPRESA EJEMPLO SA", counterparty="ANA EJEMPLO",
                         category_id=own, status="manual"))  # lo que pusiste tú no se toca
    s.commit()
    assert cat.reclassify_auto(s) == 1
    got = {t.external_id: t.category_id for t in s.query(db.Transaction)}
    assert got == {"n1": cid(s, "Nómina / Ingresos"), "m1": own}


# ---------------------------------------------------------------------------
# Las mismas cifras en todas las pantallas (RNF-012)
# ---------------------------------------------------------------------------
def _datos_de_dos_meses(s, hoy):
    """Mes actual y anterior con devoluciones, pendientes, traspasos, ingresos y florines."""
    actual = hoy.replace(day=1)
    previo = stats.add_months(actual, -1)
    fx.store_rates(s, "HUF", {previo: 400.0, actual: 400.0})
    filas = [
        (previo, -120.0, "Supermercado"), (previo, 20.0, "Supermercado"),  # devolución: resta
        (previo, -45.5, "Restaurantes y bares"), (previo, 2100.0, "Nómina / Ingresos"),
        (previo, -300.0, "Entre mis cuentas"), (previo, 300.0, "Entre mis cuentas"),  # traspaso: no cuenta
        (previo, -12.0, None), (previo, 8.0, None),  # pendientes, por su signo
        (actual, -60.0, "Supermercado"), (actual, -30.0, "Restaurantes y bares"),
        (actual, 15.0, "Restaurantes y bares"), (actual, -7.25, None),
    ]
    for i, (d, amount, name) in enumerate(filas):
        s.add(db.Transaction(account_id="a", external_id=f"t{i}", booking_date=d, amount=amount,
                             description=f"MOV {i}", category_id=cid(s, name) if name else None,
                             status="auto" if name else "pendiente"))
    s.add(db.Transaction(account_id="h", external_id="huf", booking_date=actual, amount=-4000.0, currency="HUF",
                         description="COMPRA EN FLORINES", category_id=cid(s, "Supermercado"), status="auto"))
    s.commit()
    fx.fill_amount_eur(s, fetch=False)
    return previo, actual


def test_las_cifras_del_mes_coinciden_en_todas_las_pantallas():
    s = make_session()
    hoy = date.today()
    previo, actual = _datos_de_dos_meses(s, hoy)
    mensual = {m["mes"]: m for m in dash_router.mensual(meses=2, session=s)}
    matriz = {t["mes"]: t for t in stats.matrix(s, meses=2)["totales"]}
    for inicio in (previo, actual):
        mes = stats.month_key(inicio)
        desde, hasta = stats.month_bounds(mes)
        d = dash_router.dashboard(desde=desde, hasta=hasta, session=s)
        gastos = round(sum(b["total"] for b in d["por_categoria"]), 2)
        ingresos = round(sum(b["total"] for b in d["por_categoria_ingresos"]), 2)
        assert d["total_gastos"] == gastos and d["total_ingresos"] == ingresos
        assert mensual[mes]["gastos"] == gastos and mensual[mes]["ingresos"] == ingresos
        assert matriz[mes]["gastos"] == gastos and matriz[mes]["ingresos"] == ingresos
        assert stats.month_cumulative(s, mes)[-1] == gastos  # la curva del mes acaba en el total
        # Informe del mes (API-017): la curva, la suma de los días y las categorías, iguales
        rep = dash_router.informe_mes(mes=mes, session=s)
        assert rep["acumulado"][-1] == gastos
        assert round(sum(x["gasto"] for x in rep["dias"]), 2) == gastos
        assert round(sum(x["ingreso"] for x in rep["dias"]), 2) == ingresos
        assert {c["category_id"]: c["total"] for c in rep["categorias"]} == {
            b["category_id"]: b["total"] for b in d["por_categoria"] if b["category_id"] is not None}
        # El detalle de cada categoría da su mismo neto
        for b in d["por_categoria"]:
            if b["category_id"] is not None:
                det = dash_router.categoria(b["category_id"], desde=desde, hasta=hasta, session=s)
                assert det["total"] == b["total"]
    # Comprobación a mano del mes anterior: 100 + 45,5 + 12 de gasto; 2.100 + 8 de ingreso
    d = dash_router.dashboard(desde=previo, hasta=stats.month_bounds(stats.month_key(previo))[1], session=s)
    assert (d["total_gastos"], d["total_ingresos"]) == (157.5, 2108.0)
    # Mes actual: 60 + 10 (florines) de súper, 15 neto de restaurantes, 7,25 pendiente
    d = dash_router.dashboard(desde=actual, hasta=stats.month_bounds(stats.month_key(actual))[1], session=s)
    assert d["total_gastos"] == 92.25


def test_los_presupuestos_ven_el_mismo_gasto_que_el_resumen():
    s = make_session()
    hoy = date.today()
    _, actual = _datos_de_dos_meses(s, hoy)
    sup = s.get(db.Category, cid(s, "Supermercado"))
    sup.budget_mode, sup.budget_value = "eur", 500.0
    s.commit()
    st = budgets.status(s, today=hoy)
    item = next(i for i in st["items"] if i["category_id"] == sup.id)
    d = dash_router.dashboard(desde=actual, hasta=hoy, session=s)
    fila = next(b for b in d["por_categoria"] if b["category_id"] == sup.id)
    assert item["gastado"] == fila["total"] == 70.0


def test_un_cargo_en_curso_y_su_confirmacion_cuentan_una_vez(monkeypatch):
    s = make_session()
    acc = s.get(db.Account, "a")
    hoy = date.today()

    def mov(ref, status):
        t = {"transaction_amount": {"amount": "12.40", "currency": "EUR"}, "credit_debit_indicator": "DBIT",
             "status": status, "booking_date": hoy.isoformat(), "remittance_information": ["SUPERMERCADO EJEMPLO"]}
        if ref:
            t["entry_reference"] = ref
        return t

    monkeypatch.setattr(eb.client, "get_account_balances", lambda uid: {"balances": []})
    for descarga in ([mov(None, "PDNG")], [mov("B1", "BOOK")], [mov("B1", "BOOK")]):  # en curso → confirmado → repetido
        monkeypatch.setattr(eb.client, "get_transactions",
                            lambda uid, d, c=None, strategy=None, _m=descarga: {"transactions": _m})
        eb.sync_account(s, acc)
        d = dash_router.dashboard(desde=hoy.replace(day=1), hasta=hoy, session=s)
        assert d["total_gastos"] == 12.4  # nunca 24,80
    assert s.query(db.Transaction).filter_by(account_id="a").count() == 1
