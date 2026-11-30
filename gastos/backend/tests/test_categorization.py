"""Tests del motor de clasificación. Usan una base SQLite en memoria."""

import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import categorization as cat
from app import database as db


def make_session():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    db.Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    s = Session()
    cat.seed_categories_and_rules(s)
    return s


def cat_name(session, cid):
    return session.get(db.Category, cid).name if cid else None


def test_supermercado_se_clasifica_solo():
    s = make_session()
    cid = cat.classify(s, "COMPRA MERCADONA SA VALENCIA", "MERCADONA")
    assert cat_name(s, cid) == "Supermercado"


def test_suscripcion_netflix():
    s = make_session()
    cid = cat.classify(s, "NETFLIX.COM", "Netflix")
    assert cat_name(s, cid) == "Suscripciones"


def test_desconocido_queda_pendiente():
    s = make_session()
    cid = cat.classify(s, "PAGO COMERCIO XYZ-123", "FERRETERIA PEPE")
    assert cid is None  # -> pendiente


def test_aprende_de_asignacion_manual():
    s = make_session()
    # Primero no lo conoce
    assert cat.classify(s, "GIMNASIO MC FIT CUOTA", "MC FIT") is None
    ocio = s.query(db.Category).filter_by(name="Ocio y cultura").first()
    # Lo asignas tú -> aprende
    cat.learn_rule(s, "MC FIT", "GIMNASIO MC FIT CUOTA", ocio.id)
    # La próxima vez ya lo clasifica solo
    cid = cat.classify(s, "MC FIT CUOTA MENSUAL", "MC FIT")
    assert cat_name(s, cid) == "Ocio y cultura"


def test_prioridad_aprendida_gana_a_default():
    s = make_session()
    # "amazon" por defecto -> Compras y ropa. Si tú decides que es Suscripciones...
    susc = s.query(db.Category).filter_by(name="Suscripciones").first()
    cat.learn_rule(s, "AMAZON PRIME", "AMAZON PRIME ES", susc.id)
    cid = cat.classify(s, "AMAZON PRIME ES MADRID", "AMAZON PRIME")
    assert cat_name(s, cid) == "Suscripciones"


def test_al_aprender_se_reclasifican_los_pendientes_parecidos():
    s = make_session()
    acc_req = db.Requisition(id="r", reference="r", institution_id="x")
    s.add(acc_req)
    s.add(db.Account(id="a", requisition_id="r"))
    for i in range(3):
        s.add(db.Transaction(account_id="a", external_id=f"g{i}", amount=-30.0,
                             description="CUOTA", counterparty="GIMNASIO ZEN", status="pendiente"))
    s.commit()
    ocio = s.query(db.Category).filter_by(name="Ocio y cultura").first()
    cat.learn_rule(s, "GIMNASIO ZEN", "CUOTA", ocio.id)
    assert cat.reclassify_pending(s) == 3
    assert s.query(db.Transaction).filter_by(status="pendiente").count() == 0
