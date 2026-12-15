"""Motor de clasificación.

Flujo:
  1. Para cada movimiento se construye un texto normalizado (concepto + comercio).
  2. Los Bizum que envías a una persona nunca se clasifican solos: quedan pendientes.
  3. Se prueban las reglas por prioridad (primero las aprendidas por ti).
  4. Si alguna casa -> categoría + estado "auto".
  5. Si ninguna casa -> sin categoría + estado "pendiente".
"""

from __future__ import annotations

import re
import unicodedata
from functools import lru_cache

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
    ("Restaurantes y bares", ["restaurante", "restaurant", "bar ", "cafeteria", "cafe ", "glovo",
                              "just eat", "uber eats", "uber *eats", "mcdonald", "burger king", "kfc",
                              "telepizza", "dominos", "starbucks", "pizzeria", "taberna",
                              "braseria", "kebab", "doner"]),
    ("Transporte", ["uber", "cabify", "taxi", "renfe", "metro", "emt", "tmb", "fgc",
                    "bus ", "alsa", "blablacar", "parking", "aparcamiento", "bicing"]),
    ("Combustible", ["repsol", "cepsa", "galp", "bp ", "shell", "petronor", "gasolinera",
                     "carburante", "estacion de servicio"]),
    ("Vivienda y suministros", ["endesa", "iberdrola", "naturgy", "holaluz", "aigues",
                                "canal de isabel", "agua", "luz ", "gas natural",
                                "alquiler", "comunidad de propietarios", "seguro hogar"]),
    ("Telefonía e internet", ["movistar", "telefonica", "vodafone", "orange", "yoigo", "masmovil",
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
    # Sin "bizum": los Bizum a personas los clasificas tú, y los pagos a comercios por
    # Bizum se clasifican por el comercio, no por el medio de pago.
    ("Transferencias", ["transferencia", "traspaso"]),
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
                        match_type="word",
                        field="texto",
                        category_id=cat_id,
                        priority=500,  # menor prioridad que las aprendidas (que usan 100)
                        is_learned=False,
                    )
                )
    _upgrade_default_rules(session)
    session.commit()


def _upgrade_default_rules(session: Session) -> None:
    """Arregla las reglas por defecto de bases de datos creadas con versiones anteriores.

    Antes eran "contains" y, como normalize() quita el espacio final, "bar " se quedaba en
    "bar" y casaba con "Barcelona" (y "dia " con "Lidia"). Ahora buscan palabras enteras.
    Además, "bizum" ya no es una regla: los Bizum a personas los clasificas tú.
    """
    defaults = session.query(db.Rule).filter(db.Rule.is_learned.is_(False), db.Rule.priority == 500)
    defaults.filter(db.Rule.pattern == "bizum").delete(synchronize_session=False)
    defaults.filter(db.Rule.match_type == "contains").update(
        {db.Rule.match_type: "word"}, synchronize_session=False
    )
    # Reglas basura que aprendía la versión antigua ("compra", "pago"…): lo clasificaban todo igual.
    session.query(db.Rule).filter(
        db.Rule.is_learned.is_(True), db.Rule.pattern.in_(GENERIC_KEYS)
    ).delete(synchronize_session=False)


# Palabras de los extractos que no identifican a ningún comercio: nunca se aprenden ni se
# usan para mover en bloque (con "compra" se iría a una categoría TODA compra con tarjeta).
GENERIC_KEYS = frozenset({
    "compra", "compras", "pago", "pagos", "bizum", "transferencia", "traspaso", "abono", "adeudo",
    "recibo", "devolucion", "anulacion", "comision", "cargo", "ingreso", "tarjeta", "compra tarj",
    "pago bizum", "bizum purchase at", "bizum payment to", "transferencia a", "traspaso a",
})


def is_generic_key(key: str) -> bool:
    return len(key) < 4 or key in GENERIC_KEYS or key.startswith("bizum:")


@lru_cache(maxsize=1024)
def _word_re(pattern: str) -> re.Pattern[str]:
    return re.compile(r"(?<![a-z0-9])" + re.escape(pattern) + r"(?![a-z0-9])")


def _rule_matches(rule: db.Rule, texto: str, comercio: str) -> bool:
    haystack = comercio if rule.field == "comercio" else texto
    pat = rule.pattern
    if rule.match_type == "equals":
        return haystack == pat
    if rule.match_type == "word":  # palabra(s) entera(s): "bar" no casa con "barcelona"
        return _word_re(pat).search(haystack) is not None
    if rule.match_type == "regex":
        try:
            return re.search(pat, haystack) is not None
        except re.error:
            return False
    return pat in haystack  # contains


# ---------------------------------------------------------------------------
# Bizum a personas: nunca se clasifican solos ni enseñan reglas. Solo tú sabes
# para qué fue cada uno (una cena a medias, un regalo, devolver un favor...).
# Los Bizum a comercios ("Bizum purchase at: X") sí: cuenta el comercio.
# ---------------------------------------------------------------------------
_BIZUM = re.compile(r"(?<![a-z])bizum(?![a-z])")
_BIZUM_COMERCIO = re.compile(r"bizum purchase|compra bizum|bizum (?:en|a) comercio")
_BIZUM_ENVIADO = re.compile(r"^(?:pago bizum|bizum payment to|bizum enviado|envio bizum)(?![a-z])")


def is_personal_bizum(description: str, counterparty: str = "", amount: float | None = None) -> bool:
    """¿Es un Bizum que tú envías a una persona? (los que recibes no cuentan)."""
    texto = normalize(f"{counterparty} {description}")
    if not _BIZUM.search(texto) or _BIZUM_COMERCIO.search(texto):
        return False
    if amount is not None:
        return amount < 0
    return _BIZUM_ENVIADO.search(normalize(description)) is not None


# Prefijos de los extractos que no dicen nada del comercio.
_PREFIXES = re.compile(
    r"^(?:anul\.?\s*)?(?:compra tarj\.?|devolucion(?: tar\.?)?|bizum purchase at:|"
    r"revert of:|return:|pago de|to)\s+"
)
_DATE = re.compile(r"^\d{2}\.\d{2}$")


def merchant_key(description: str, counterparty: str = "") -> str:
    """El comercio de un movimiento, para aprender reglas que valgan la próxima vez.

    "COMPRA TARJ. 1234XXXXXXXX9999 CAFELUNA-GIRONA" -> "cafeluna"
    "Bizum purchase at: JUEGOS ONLINE SA"                -> "juegos online sa"
    "Spotify P000A000X0-Stockholm"                   -> "spotify"
    """
    if normalize(counterparty):
        return normalize(counterparty)
    text = normalize(description)
    is_card = bool(re.match(r"^(?:anul\.?\s*)?(?:compra tarj|devolucion)", text))
    for _ in range(3):  # "ANUL COMPRA TARJ. ..." / "Revert of: Bizum purchase at: ..."
        text = _PREFIXES.sub("", text)
    # Fuera números de tarjeta, fechas e identificadores (3+ cifras).
    words = [
        w for w in text.split()
        if "xxxx" not in w and not _DATE.match(w) and sum(ch.isdigit() for ch in w) < 3
    ]
    key = " ".join(words)
    if is_card and "-" in key:
        key = key.rsplit("-", 1)[0]  # Sabadell añade "-CIUDAD" al comercio
    key = key.strip(" -*.,")
    return key if len(key) >= 4 else ""


def classify(
    session: Session, description: str, counterparty: str, amount: float | None = None
) -> int | None:
    """Devuelve el id de categoría o None si queda pendiente.

    Las reglas se ordenan por prioridad ascendente (100 = aprendidas primero,
    500 = por defecto después). Los Bizum a personas siempre quedan pendientes.
    """
    if is_personal_bizum(description, counterparty, amount):
        return None
    texto = normalize(f"{counterparty} {description}")
    comercio = normalize(counterparty)

    rules = session.query(db.Rule).order_by(db.Rule.priority.asc(), db.Rule.id.asc()).all()
    for rule in rules:
        if _rule_matches(rule, texto, comercio):
            return rule.category_id
    return None


def learn_rule(
    session: Session, counterparty: str, description: str, category_id: int,
    amount: float | None = None,
) -> None:
    """Crea una regla aprendida a partir de una asignación manual.

    Aprende el comercio (no la primera palabra del concepto, que en los extractos suele
    ser "COMPRA" o "PAGO" y acabaría clasificándolo todo igual). Los Bizum a personas
    no enseñan nada: el próximo puede ser para otra cosa.
    """
    if is_personal_bizum(description, counterparty, amount):
        return
    field = "comercio" if normalize(counterparty) else "texto"
    key = merchant_key(description, counterparty)
    if not key:
        return
    learn_key(session, key, category_id, field)


def learn_key(session: Session, key: str, category_id: int, field: str = "texto") -> None:
    """Crea (o actualiza) la regla aprendida «si el texto contiene `key` → categoría»."""
    if is_generic_key(key):
        return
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


def same_merchant(session: Session, key: str) -> list[db.Transaction]:
    """Todos los movimientos de un comercio (los Bizum a personas nunca entran)."""
    if is_generic_key(key):
        return []
    return [
        t for t in session.query(db.Transaction).all()
        if key in normalize(f"{t.counterparty} {t.description}")
        and not is_personal_bizum(t.description, t.counterparty, t.amount)
    ]


def move_merchant(session: Session, key: str, category_id: int, learn: bool = True,
                  only_pending: bool = False) -> int:
    """Pasa TODO lo de un comercio (o lo que contiene un texto) a una categoría, ya
    clasificado o no, y lo aprende para lo que llegue. Cuenta como decisión tuya ("manual").
    Devuelve cuántos movimientos son."""
    txns = same_merchant(session, key)
    if only_pending:
        txns = [t for t in txns if t.status == "pendiente"]
    for t in txns:
        t.category_id = category_id
        t.status = "manual"
    if txns and learn:
        learn_key(session, key, category_id)
    session.commit()
    return len(txns)


def reclassify_pending(session: Session) -> int:
    """Aplica las reglas (incluidas las recién aprendidas) a los pendientes.

    Devuelve cuántos movimientos han dejado de estar pendientes.
    """
    fixed = 0
    for txn in session.query(db.Transaction).filter(db.Transaction.status == "pendiente").all():
        category_id = classify(session, txn.description, txn.counterparty, txn.amount)
        if category_id is not None:
            txn.category_id = category_id
            txn.status = "auto"
            fixed += 1
    session.commit()
    return fixed


def reclassify_auto(session: Session) -> int:
    """Vuelve a pasar las reglas por lo clasificado automáticamente (nunca toca lo tuyo).

    Útil cuando cambian las reglas: lo que ya no casa con ninguna vuelve a Pendientes.
    Devuelve cuántos movimientos han cambiado.
    """
    changed = 0
    for txn in session.query(db.Transaction).filter(db.Transaction.status == "auto").all():
        category_id = classify(session, txn.description, txn.counterparty, txn.amount)
        if category_id != txn.category_id:
            txn.category_id = category_id
            txn.status = "pendiente" if category_id is None else "auto"
            changed += 1
    session.commit()
    return changed
