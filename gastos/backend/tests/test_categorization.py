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
    cid = cat.classify(s, "PAGO COMERCIO XYZ-123", "COMERCIAL PEPE")
    assert cid is None  # -> pendiente


def test_aprende_de_asignacion_manual():
    s = make_session()
    # Primero no lo conoce
    assert cat.classify(s, "ASOC ZEN CUOTA", "ZEN SPORTS") is None
    ocio = s.query(db.Category).filter_by(name="Ocio y cultura").first()
    # Lo asignas tú -> aprende
    cat.learn_rule(s, "ZEN SPORTS", "ASOC ZEN CUOTA", ocio.id)
    # La próxima vez ya lo clasifica solo
    cid = cat.classify(s, "ZEN SPORTS CUOTA MENSUAL", "ZEN SPORTS")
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


def test_reglas_por_defecto_buscan_palabras_enteras():
    s = make_session()
    # "bar" no casa con "Barcelona" ni "dia" con "Comedia"
    assert cat_name(s, cat.classify(s, "COMPRA TARJ. 1234XXXXXXXX9999 RENFE CERCANIAS-BARCELONA", "")) == "Transporte"
    assert cat.classify(s, "COMPRA TARJ. 1234XXXXXXXX9999 TALLER NORTE-BARCELONA", "") is None
    assert cat_name(s, cat.classify(s, "COMPRA TARJ. 1234XXXXXXXX9999 BAR CENTRAL-BARCELONA", "")) == "Restaurantes y bares"
    # "metro" no casa con "Metropolis" ni "hospital" con "L'Hospitalet"
    assert cat.classify(s, "GIMNASIOS METROPOLIS, S.L.", "") is None
    assert cat.classify(s, "COMPRA TARJ. 1234XXXXXXXX9999 T MOBILITAT. APP-HOSPITALET", "") is None
    # Uber Eats es comida, no transporte
    assert cat_name(s, cat.classify(s, "COMPRA TARJ. 1234XXXXXXXX9999 18.10 UBER *EATS-HELP.UBER.COM", "")) == "Comida a domicilio"


def test_base_antigua_se_actualiza_al_arrancar():
    s = make_session()
    s.query(db.Rule).filter_by(is_learned=False).update({db.Rule.match_type: "contains"})
    transf = s.query(db.Category).filter_by(name="Transferencias").first()
    s.add(db.Rule(pattern="bizum", match_type="contains", field="texto", category_id=transf.id,
                  priority=500, is_learned=False))
    s.commit()
    cat.seed_categories_and_rules(s)
    assert s.query(db.Rule).filter_by(is_learned=False, match_type="contains").count() == 0
    assert s.query(db.Rule).filter_by(pattern="bizum").count() == 0


def test_bizum_a_persona_nunca_se_clasifica_ni_ensena():
    s = make_session()
    ocio = s.query(db.Category).filter_by(name="Ocio y cultura").first()
    cat.learn_rule(s, "", "PAGO BIZUM ANA P G", ocio.id, amount=-12.0)
    cat.learn_rule(s, "", "Bizum payment to: Luis S.M.", ocio.id, amount=-20.0)
    assert s.query(db.Rule).filter_by(is_learned=True).count() == 0
    assert cat.classify(s, "PAGO BIZUM ANA P G", "", -12.0) is None
    assert cat.classify(s, "Bizum payment to: Luis S.M.", "", -20.0) is None
    # Aunque una regla casara con el texto, el Bizum a una persona queda pendiente
    s.add(db.Rule(pattern="ana p", match_type="contains", field="texto", category_id=ocio.id,
                  priority=100, is_learned=True))
    s.commit()
    assert cat.classify(s, "PAGO BIZUM ANA P G", "", -12.0) is None


def test_bizum_a_comercio_y_recibidos_si_se_clasifican():
    s = make_session()
    ocio = s.query(db.Category).filter_by(name="Ocio y cultura").first()
    cat.learn_rule(s, "", "Bizum purchase at: CINES XYZ", ocio.id, amount=-9.0)
    assert cat_name(s, cat.classify(s, "Bizum purchase at: CINES XYZ", "", -9.0)) == "Ocio y cultura"
    assert not cat.is_personal_bizum("Dinero añadido a través de BIZUM", "", 20.0)
    assert not cat.is_personal_bizum("Bizum purchase at: CINES XYZ", "", -9.0)


def test_aprende_el_comercio_no_la_palabra_compra():
    s = make_session()
    ocio = s.query(db.Category).filter_by(name="Ocio y cultura").first()
    cat.learn_rule(s, "", "COMPRA TARJ. 1234XXXXXXXX9999 SALA ORBITA-GIRONA", ocio.id, amount=-10.0)
    rule = s.query(db.Rule).filter_by(is_learned=True).one()
    assert rule.pattern == "sala orbita"
    # Otra compra con tarjeta en otro sitio no se ve afectada
    assert cat.classify(s, "COMPRA TARJ. 1234XXXXXXXX9999 COMERCIAL PEPE-BADALONA", "", -5.0) is None


def test_merchant_key():
    k = cat.merchant_key
    assert k("COMPRA TARJ. 1234XXXXXXXX9999 CAFELUNA-GIRONA") == "cafeluna"
    assert k("COMPRA TARJ. 1234XXXXXXXX9999 Spotify P000A000X0-Stockholm") == "spotify"
    assert k("DEVOLUCION TAR.1234XXXXXXXX9999 19.08 MUEBLESHOP-VALENCIA") == "muebleshop"
    assert k("ANUL COMPRA TARJ. 1234XXXXXXXX9999 04.10 UBER *ONE MEM-Amsterdam NL") == "uber *one mem"
    assert k("Revert of: Bizum purchase at: CASINO EJEMPLO") == "casino ejemplo"
    assert k("TELEFONOS TELEFONICA DE ESPANA SAU FIJOxxxxxx000.nov") == "telefonos telefonica de espana sau"
    assert k("Carrefour Express") == "carrefour express"
    assert k("PAGO", "MERCADONA") == "mercadona"
    assert k("X1") == ""


def test_reclassify_auto_devuelve_a_pendientes_lo_que_ya_no_casa():
    s = make_session()
    s.add(db.Requisition(id="r", reference="r", institution_id="x"))
    s.add(db.Account(id="a", requisition_id="r"))
    transf = s.query(db.Category).filter_by(name="Transferencias").first()
    s.add(db.Transaction(account_id="a", external_id="b1", amount=-15.0, description="PAGO BIZUM ANA P G",
                         category_id=transf.id, status="auto"))
    s.add(db.Transaction(account_id="a", external_id="b2", amount=-15.0, description="PAGO BIZUM LUIS S M",
                         category_id=transf.id, status="manual"))
    s.commit()
    assert cat.reclassify_auto(s) == 1
    assert s.query(db.Transaction).filter_by(external_id="b1").one().status == "pendiente"
    assert s.query(db.Transaction).filter_by(external_id="b2").one().status == "manual"  # lo tuyo no se toca


def test_mover_todo_un_comercio_de_categoria():
    s = make_session()
    s.add(db.Requisition(id="r", reference="r", institution_id="x"))
    s.add(db.Account(id="a", requisition_id="r"))
    ocio = s.query(db.Category).filter_by(name="Ocio y cultura").first()
    rest = s.query(db.Category).filter_by(name="Restaurantes y bares").first()
    rows = [("g1", "COMPRA TARJ. 1234XXXXXXXX9999 CATERING SOL-LLEIDA", "auto", ocio.id),
            ("g2", "COMPRA TARJ. 1234XXXXXXXX9999 CATERING SOL-LLEIDA", "pendiente", None),
            ("g3", "COMPRA TARJ. 1234XXXXXXXX9999 CATERING SOL-GIRONA", "manual", ocio.id),
            ("x1", "COMPRA TARJ. 1234XXXXXXXX9999 OTRA COSA-SABADELL", "auto", ocio.id),
            ("b1", "PAGO BIZUM CATERING SOL", "pendiente", None)]  # Bizum a una persona: nunca
    for ext, desc, st, cid in rows:
        s.add(db.Transaction(account_id="a", external_id=ext, amount=-4.11, description=desc,
                             status=st, category_id=cid))
    s.commit()
    assert cat.move_merchant(s, "catering sol", rest.id) == 3
    got = {t.external_id: (t.category_id, t.status) for t in s.query(db.Transaction)}
    assert got["g1"] == got["g2"] == got["g3"] == (rest.id, "manual")
    assert got["x1"] == (ocio.id, "auto") and got["b1"] == (None, "pendiente")
    # Lo que llegue de ese comercio ya va a la nueva categoría
    assert cat_name(s, cat.classify(s, "COMPRA TARJ. 1234XXXXXXXX9999 CATERING SOL-LLEIDA", "", -4.23)) == "Restaurantes y bares"
    assert cat.move_merchant(s, "bizum:ana", rest.id) == 0


def test_nunca_se_aprenden_palabras_genericas_y_las_viejas_se_borran():
    s = make_session()
    sup = s.query(db.Category).filter_by(name="Supermercado").first()
    # Lo que dejaba la versión antigua al asignar "COMPRA TARJ. …" o "PAGO BIZUM …"
    for p in ("compra", "pago", "bizum"):
        s.add(db.Rule(pattern=p, match_type="contains", field="texto", category_id=sup.id,
                      priority=100, is_learned=True))
    s.commit()
    cat.seed_categories_and_rules(s)  # al arrancar
    assert s.query(db.Rule).filter_by(is_learned=True).count() == 0
    cat.learn_key(s, "compra", sup.id)
    assert s.query(db.Rule).filter_by(is_learned=True).count() == 0
    assert cat.move_merchant(s, "compra", sup.id) == 0  # nunca "toda compra con tarjeta"


def test_similares_cuenta_pendientes_ejemplos_y_acepta_otra_clave():
    from datetime import date
    from app.routers.transactions import similares

    s = make_session()
    s.add(db.Requisition(id="r", reference="r", institution_id="x"))
    s.add(db.Account(id="a", requisition_id="r"))
    ocio = s.query(db.Category).filter_by(name="Ocio y cultura").first()
    rows = [("g1", "COMPRA TARJ. 1234XXXXXXXX9999 CATERING SOL-LLEIDA", "pendiente", None, 1),
            ("g2", "COMPRA TARJ. 1234XXXXXXXX9999 CATERING SOL-LLEIDA", "pendiente", None, 2),
            ("g3", "COMPRA TARJ. 1234XXXXXXXX9999 CATERING SOL-GIRONA", "manual", ocio.id, 3),
            ("x1", "COMPRA TARJ. 1234XXXXXXXX9999 CATERING LUNA-SABADELL", "pendiente", None, 4)]
    for ext, desc, st, cid, d in rows:
        s.add(db.Transaction(account_id="a", external_id=ext, amount=-4.11, description=desc,
                             status=st, category_id=cid, booking_date=date(2026, 12, d)))
    s.commit()
    g1 = s.query(db.Transaction).filter_by(external_id="g1").one()

    r = similares(g1.id, None, s)
    assert (r["clave"], r["otros"], r["pendientes"]) == ("catering sol", 2, 1)
    assert r["ejemplos"][0]["fecha"] == "2026-12-03" and r["ejemplos"][0]["categoria"] == "Ocio y cultura"
    # Con otra clave (el «concepto» que eliges tú) entran más
    r = similares(g1.id, "Catering", s)
    assert (r["clave"], r["otros"], r["pendientes"]) == ("catering", 3, 2)
    # Claves genéricas o cortas no valen: lo clasificarían todo igual
    assert similares(g1.id, "compra", s)["generica"] is True
    assert similares(g1.id, "ab", s)["otros"] == 0


def test_borrar_restaurar_y_no_vuelve_al_sincronizar():
    from datetime import date
    from app import enablebanking as eb
    from app import schemas
    from app.routers.transactions import borrar, restaurar

    s = make_session()
    s.add(db.Requisition(id="r", reference="r", institution_id="x"))
    acc = db.Account(id="a", requisition_id="r")
    s.add(acc)
    s.commit()
    raw = {"entry_reference": "E1", "booking_date": "2026-12-01", "credit_debit_indicator": "DBIT",
           "transaction_amount": {"amount": "12.50", "currency": "EUR"}, "remittance_information": ["CAFE LUNA"]}
    assert eb.upsert_transactions(s, acc, [raw]) == 1
    t = s.query(db.Transaction).one()
    r = borrar(t.id, s)
    assert s.query(db.Transaction).count() == 0
    # La siguiente sincronización no lo vuelve a meter
    assert eb.upsert_transactions(s, acc, [raw]) == 0
    restaurar(schemas.RestoreIn(account_id=r["account_id"], external_id=r["external_id"]), s)
    t = s.query(db.Transaction).one()
    assert (t.amount, t.booking_date, t.description) == (-12.5, date(2026, 12, 1), "CAFE LUNA")
    assert s.query(db.DeletedTransaction).count() == 0


def test_clasificar_resultados_de_una_busqueda():
    from app.routers.transactions import coincidencias

    s = make_session()
    s.add(db.Requisition(id="r", reference="r", institution_id="x"))
    s.add(db.Account(id="a", requisition_id="r"))
    ocio = s.query(db.Category).filter_by(name="Ocio y cultura").first()
    rest = s.query(db.Category).filter_by(name="Restaurantes y bares").first()
    for ext, desc, st, cid in [("1", "TORNEO NORTE NORTE", "pendiente", None), ("2", "TORNEO NORTE SUR", "manual", ocio.id),
                               ("3", "OTRA COSA", "pendiente", None)]:
        s.add(db.Transaction(account_id="a", external_id=ext, amount=-10, description=desc, status=st, category_id=cid))
    s.commit()
    assert coincidencias("Tórneo", s) == {"clave": "torneo", "total": 2, "pendientes": 1, "generica": False}
    # Solo los pendientes y sin aprender regla
    assert cat.move_merchant(s, "torneo", rest.id, learn=False, only_pending=True) == 1
    got = {t.external_id: t.category_id for t in s.query(db.Transaction)}
    assert got == {"1": rest.id, "2": ocio.id, "3": None}
    assert cat.classify(s, "TORNEO NORTE ESTE", "", -5) is None


def test_catalogo_fiestas_tabaco_y_traspasos_propios():
    s = make_session()
    n = lambda *a: cat_name(s, cat.classify(s, *a))
    assert n("COMPRA TARJ. 5402XXXXXXXX1234 ESTANCO N 23-BADALONA", "", -5.4) == "Tabaco"
    assert n("COMPRA TARJ. 5402XXXXXXXX1234 DISCOTECA SUTTON-BARCELONA", "", -20.0) == "Fiestas"
    assert n("Card payment", "Razzmatazz", -15.0) == "Fiestas"
    assert n("COMPRA TARJ. 5402XXXXXXXX1234 GLOVO*BURGER-BARCELONA", "", -18.0) == "Comida a domicilio"
    assert n("Card payment", "Anthropic", -20.0) == "Suscripciones"
    assert n("Card payment", "Netflix", -13.99) == "Suscripciones"
    # Lo que va a tu nombre es un traspaso entre tus cuentas (no cuenta como ingreso ni gasto)
    assert n("TRANSFERENCIA A EUDALD EJEMPLO", "", -300.0) == "Entre mis cuentas"
    assert n("Payment from EUDALD EJEMPLO", "", 300.0) == "Entre mis cuentas"
    assert n("Top-Up by *1234", "", 100.0) == "Entre mis cuentas"
    assert s.query(db.Category).filter_by(name="Entre mis cuentas").one().kind == "traspaso"
    # Un Bizum que te mandan → reembolsos; uno que envías sigue pendiente
    assert n("BIZUM DE MARTA G CENA", "", 15.0) == "Bizum y reembolsos"
    assert cat.classify(s, "PAGO BIZUM MARTA G", "", -15.0) is None


def test_mcc_cuando_no_hay_regla():
    s = make_session()
    assert cat_name(s, cat.classify(s, "Card payment", "Casa Pepe SL", -9.0, "5993")) == "Tabaco"
    assert cat_name(s, cat.classify(s, "Card payment", "Sala Nova", -9.0, "5813")) == "Fiestas"
    assert cat_name(s, cat.classify(s, "Card payment", "Zxq Comercial", -9.0, "5411")) == "Supermercado"
    assert cat.classify(s, "Card payment", "Zxq Comercial", -9.0, "") is None
    assert cat.mcc_category("abc") is None


def test_base_con_catalogo_viejo_se_pone_al_dia():
    s = make_session()
    s.add(db.Requisition(id="r", reference="r", institution_id="x"))
    s.add(db.Account(id="a", requisition_id="r"))
    rest = s.query(db.Category).filter_by(name="Restaurantes y bares").first()
    ocio = s.query(db.Category).filter_by(name="Ocio y cultura").first()
    nomina = s.query(db.Category).filter_by(name="Nómina / Ingresos").first()
    # Simula una base antigua: sin las categorías nuevas y con movimientos ya clasificados
    for name in ("Fiestas", "Tabaco", "Entre mis cuentas", "Comida a domicilio"):
        c = s.query(db.Category).filter_by(name=name).one()
        s.query(db.Rule).filter_by(category_id=c.id).delete()
        s.delete(c)
    s.get(db.Setting, "catalogo").value = "viejo"
    rows = [("1", "GLOVO APP", "auto", rest.id), ("2", "ESTANCO 5", "pendiente", None),
            ("3", "GLOVO APP", "manual", ocio.id), ("4", "TRANSFERENCIA DE EUDALD EJEMPLO", "manual", nomina.id)]
    for ext, desc, st, cid in rows:
        s.add(db.Transaction(account_id="a", external_id=ext, amount=-10, description=desc, status=st, category_id=cid))
    s.commit()
    assert cat.upgrade_catalog(s) is True
    got = {t.external_id: (cat_name(s, t.category_id), t.status) for t in s.query(db.Transaction)}
    assert got["1"] == ("Comida a domicilio", "auto")      # lo automático se reclasifica
    assert got["2"] == ("Tabaco", "auto")                  # lo pendiente también
    assert got["3"] == ("Ocio y cultura", "manual")        # lo tuyo no se toca
    assert got["4"] == ("Entre mis cuentas", "auto")       # salvo tus traspasos
    assert cat.upgrade_catalog(s) is False                 # una sola vez por versión


def test_catalogo_nunca_retrocede():
    """Un despliegue antiguo que siga vivo (URL fija de Vercel) no deshace el catálogo nuevo."""
    s = make_session()
    assert s.get(db.Setting, "catalogo").value == cat.CATALOG_VERSION
    s.get(db.Setting, "catalogo").value = "2999-01-01"    # lo puso un código más nuevo que este
    s.commit()
    assert cat.upgrade_catalog(s) is False
    assert s.get(db.Setting, "catalogo").value == "2999-01-01"
    s.get(db.Setting, "catalogo").value = "2000-01-01"    # uno más viejo: sí se pone al día
    s.commit()
    assert cat.upgrade_catalog(s) is True
    assert s.get(db.Setting, "catalogo").value == cat.CATALOG_VERSION


def test_guardar_solo_desde_una_fecha():
    from datetime import date
    from app import enablebanking as eb
    from app import schemas
    from app.routers.transactions import inicio, set_inicio

    s = make_session()
    s.add(db.Requisition(id="r", reference="r", institution_id="x"))
    acc = db.Account(id="a", requisition_id="r")
    s.add(acc)
    for ext, d in [("1", date(2026, 8, 31)), ("2", date(2026, 9, 1)), ("3", date(2026, 12, 1))]:
        s.add(db.Transaction(account_id="a", external_id=ext, amount=-1, description="X", booking_date=d))
    s.commit()
    assert inicio(date(2026, 9, 1), s) == {"desde": None, "anteriores": 1}
    assert set_inicio(schemas.DataStartIn(desde=date(2026, 9, 1)), s) == {"desde": "2026-09-01", "borrados": 1}
    assert sorted(t.external_id for t in s.query(db.Transaction)) == ["2", "3"]
    # Lo anterior a esa fecha ya no entra al sincronizar
    old = {"entry_reference": "V", "booking_date": "2026-07-10", "credit_debit_indicator": "DBIT",
           "transaction_amount": {"amount": "5", "currency": "EUR"}, "remittance_information": ["VIEJO"]}
    new = {**old, "entry_reference": "N", "booking_date": "2026-10-10"}
    assert eb.upsert_transactions(s, acc, [old, new]) == 1
    assert inicio(None, s)["desde"] == "2026-09-01"


def test_categorias_antiguas_se_juntan():
    s = make_session()
    s.add(db.Requisition(id="r", reference="r", institution_id="x"))
    s.add(db.Account(id="a", requisition_id="r"))
    # Base antigua: «Combustible» con un movimiento, un límite y una regla tuya
    comb = db.Category(name="Combustible", color="#000", kind="gasto", is_system=True, budget_mode="eur", budget_value=80)
    s.add(comb)
    s.flush()
    s.add(db.Transaction(account_id="a", external_id="1", amount=-40, description="GASOLINERA X", status="manual", category_id=comb.id))
    s.add(db.Rule(pattern="gasolinera x", match_type="contains", field="texto", category_id=comb.id, priority=100, is_learned=True))
    s.get(db.Setting, "catalogo").value = "viejo"
    s.commit()
    cat.upgrade_catalog(s)
    assert s.query(db.Category).filter_by(name="Combustible").count() == 0
    transp = s.query(db.Category).filter_by(name="Transporte").one()
    t = s.query(db.Transaction).one()
    assert (t.category_id, t.status) == (transp.id, "manual")
    assert (transp.budget_mode, transp.budget_value) == ("eur", 80)
    assert s.query(db.Rule).filter_by(pattern="gasolinera x").one().category_id == transp.id
    names = [c.name for c in s.query(db.Category)]
    assert len(names) == len(cat.DEFAULT_CATEGORIES)


def test_api_categorias_en_orden_y_con_grupo():
    from app.routers.categories import list_categories

    s = make_session()
    s.add(db.Category(name="Zumos", color="#000", kind="gasto"))
    s.commit()
    out = list_categories(s)
    assert [c.name for c in out[:3]] == ["Supermercado", "Restaurantes y bares", "Comida a domicilio"]
    assert out[0].grupo == "Comida y salir" and out[-1].name == "Zumos" and out[-1].grupo == "Tuyas"
