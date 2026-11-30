"""Motor de clasificación.

Flujo:
  1. Para cada movimiento se construye un texto normalizado (concepto + comercio).
  2. Se prueban las reglas por prioridad (primero las aprendidas por ti).
  3. Si alguna casa -> categoría + estado "auto".
  4. Si ninguna casa -> sin categoría + estado "pendiente".
"""

from __future__ import annotations

import re
import unicodedata

from sqlalchemy.orm import Session

from . import database as db

# ---------------------------------------------------------------------------
# Categorías por defecto (se crean la primera vez). Puedes editarlas luego.
# ---------------------------------------------------------------------------
DEFAULT_CATEGORIES: list[dict] = [
    {"name": "Supermercado", "emoji": "🛒", "color": "#4CAF50", "kind": "gasto"},
    {"name": "Restaurantes y bares", "emoji": "🍽️", "color": "#FF7043", "kind": "gasto"},
    {"name": "Transporte", "emoji": "🚇", "color": "#42A5F5", "kind": "gasto"},
    {"name": "Combustible", "emoji": "⛽", "color": "#8D6E63", "kind": "gasto"},
    {"name": "Vivienda y suministros", "emoji": "🏠", "color": "#5C6BC0", "kind": "gasto"},
    {"name": "Telefonía e internet", "emoji": "📱", "color": "#26C6DA", "kind": "gasto"},
    {"name": "Suscripciones", "emoji": "🔁", "color": "#AB47BC", "kind": "gasto"},
    {"name": "Compras y ropa", "emoji": "🛍️", "color": "#EC407A", "kind": "gasto"},
    {"name": "Salud y farmacia", "emoji": "💊", "color": "#EF5350", "kind": "gasto"},
    {"name": "Ocio y cultura", "emoji": "🎬", "color": "#FFCA28", "kind": "gasto"},
    {"name": "Cajero / Efectivo", "emoji": "💵", "color": "#78909C", "kind": "gasto"},
    {"name": "Comisiones e intereses", "emoji": "🏦", "color": "#90A4AE", "kind": "gasto"},
    {"name": "Nómina / Ingresos", "emoji": "💰", "color": "#66BB6A", "kind": "ingreso"},
    {"name": "Transferencias", "emoji": "↔️", "color": "#BDBDBD", "kind": "gasto"},
    {"name": "Otros", "emoji": "❓", "color": "#9E9E9E", "kind": "gasto"},
]

# Reglas por defecto: (categoría, [palabras clave]). Pensadas para España.
DEFAULT_RULES: list[tuple[str, list[str]]] = [
    ("Supermercado", ["mercadona", "carrefour", "lidl", "dia ", "consum", "alcampo",
                       "eroski", "aldi", "supercor", "el corte ingles supe", "bonpreu",
                       "condis", "caprabo", "ahorramas", "supermercado"]),
    ("Restaurantes y bares", ["restaurante", "bar ", "cafeteria", "cafe ", "glovo",
                              "just eat", "uber eats", "mcdonald", "burger king", "kfc",
                              "telepizza", "dominos", "starbucks", "pizzeria", "taberna"]),
    ("Transporte", ["uber", "cabify", "taxi", "renfe", "metro", "emt", "tmb", "fgc",
                    "bus ", "alsa", "blablacar", "parking", "aparcamiento", "bicing"]),
    ("Combustible", ["repsol", "cepsa", "galp", "bp ", "shell", "petronor", "gasolinera",
                     "carburante", "estacion de servicio"]),
    ("Vivienda y suministros", ["endesa", "iberdrola", "naturgy", "holaluz", "aigues",
                                "canal de isabel", "agua", "luz ", "gas natural",
                                "alquiler", "comunidad de propietarios", "seguro hogar"]),
    ("Telefonía e internet", ["movistar", "vodafone", "orange", "yoigo", "masmovil",
                              "pepephone", "digi", "o2 ", "jazztel", "lowi"]),
    ("Suscripciones", ["netflix", "spotify", "hbo", "disney", "amazon prime", "youtube premium",
                       "apple.com/bill", "icloud", "google storage", "dropbox", "notion",
                       "openai", "chatgpt", "github", "patreon", "twitch"]),
    ("Compras y ropa", ["amazon", "aliexpress", "zara", "pull&bear", "bershka", "mango",
                        "decathlon", "primark", "el corte ingles", "mediamarkt", "pccomponentes",
                        "ikea", "leroy merlin"]),
    ("Salud y farmacia", ["farmacia", "parafarmacia", "clinica", "dentista", "hospital",
                          "sanitas", "adeslas", "dkv ", "optica"]),
    ("Ocio y cultura", ["cine", "cinesa", "yelmo", "teatro", "museo", "fnac", "casa del libro",
                        "steam", "playstation", "nintendo", "concierto", "entradas"]),
    ("Cajero / Efectivo", ["cajero", "reintegro", "retirada efectivo", "atm", "disposicion efectivo"]),
    ("Comisiones e intereses", ["comision", "comisión", "intereses", "mantenimiento cuenta",
                                "cuota tarjeta"]),
    ("Nómina / Ingresos", ["nomina", "nómina", "salario", "transferencia recibida",
                           "abono", "devolucion", "ingreso"]),
    ("Transferencias", ["transferencia", "bizum", "traspaso"]),
]


def strip_accents(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn")


def normalize(text: str) -> str:
    return strip_accents((text or "").lower()).strip()


def seed_categories_and_rules(session: Session) -> None:
    """Crea categorías y reglas por defecto si la tabla está vacía."""
    if session.query(db.Category).count() == 0:
        for c in DEFAULT_CATEGORIES:
            session.add(db.Category(is_system=True, **c))
        session.flush()

    if session.query(db.Rule).count() == 0:
        cats = {c.name: c.id for c in session.query(db.Category).all()}
        for cat_name, keywords in DEFAULT_RULES:
            cat_id = cats.get(cat_name)
            if not cat_id:
                continue
            for kw in keywords:
                session.add(
                    db.Rule(
                        pattern=normalize(kw),
                        match_type="contains",
                        field="texto",
                        category_id=cat_id,
                        priority=500,  # menor prioridad que las aprendidas (que usan 100)
                        is_learned=False,
                    )
                )
    session.commit()


def _rule_matches(rule: db.Rule, texto: str, comercio: str) -> bool:
    haystack = comercio if rule.field == "comercio" else texto
    pat = rule.pattern
    if rule.match_type == "equals":
        return haystack == pat
    if rule.match_type == "regex":
        try:
            return re.search(pat, haystack) is not None
        except re.error:
            return False
    return pat in haystack  # contains


def classify(session: Session, description: str, counterparty: str) -> int | None:
    """Devuelve el id de categoría o None si queda pendiente.

    Las reglas se ordenan por prioridad ascendente (100 = aprendidas primero,
    500 = por defecto después).
    """
    texto = normalize(f"{counterparty} {description}")
    comercio = normalize(counterparty)

    rules = session.query(db.Rule).order_by(db.Rule.priority.asc(), db.Rule.id.asc()).all()
    for rule in rules:
        if _rule_matches(rule, texto, comercio):
            return rule.category_id
    return None


def learn_rule(session: Session, counterparty: str, description: str, category_id: int) -> None:
    """Crea una regla aprendida a partir de una asignación manual.

    Usa el comercio si existe; si no, una palabra significativa del concepto.
    """
    key = normalize(counterparty)
    field = "comercio"
    if not key:
        # Sin comercio: usamos la primera "palabra" larga del concepto.
        words = [w for w in normalize(description).split() if len(w) >= 4]
        if not words:
            return
        key = words[0]
        field = "texto"

    existing = (
        session.query(db.Rule)
        .filter(db.Rule.pattern == key, db.Rule.field == field, db.Rule.is_learned.is_(True))
        .first()
    )
    if existing:
        existing.category_id = category_id
    else:
        session.add(
            db.Rule(
                pattern=key,
                match_type="contains",
                field=field,
                category_id=category_id,
                priority=100,
                is_learned=True,
            )
        )
    session.commit()


def reclassify_pending(session: Session) -> int:
    """Aplica las reglas (incluidas las recién aprendidas) a los pendientes.

    Devuelve cuántos movimientos han dejado de estar pendientes.
    """
    fixed = 0
    for txn in session.query(db.Transaction).filter(db.Transaction.status == "pendiente").all():
        category_id = classify(session, txn.description, txn.counterparty)
        if category_id is not None:
            txn.category_id = category_id
            txn.status = "auto"
            fixed += 1
    session.commit()
    return fixed
