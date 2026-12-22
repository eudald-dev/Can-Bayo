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
from datetime import date
from functools import lru_cache

from sqlalchemy.orm import Session

from . import database as db

# ---------------------------------------------------------------------------
# Catálogo de categorías y reglas por defecto. Pensado para España.
# Se crea la primera vez y, cuando sube CATALOG_VERSION (una fecha, nunca hacia atrás), se
# añaden al arrancar las categorías que falten y se rehacen las reglas por defecto (las
# tuyas no se tocan).
# ---------------------------------------------------------------------------
CATALOG_VERSION = "2026-12-22"  # tu nombre solo en la contraparte de un ingreso ya no es traspaso

# Grupos, en el orden en que se enseñan. Cada categoría del catálogo pertenece a uno.
GROUPS = ["Comida y salir", "Moverse", "Casa y facturas", "Compras y personal", "Ocio",
          "Dinero", "Entradas", "Entre cuentas"]

DEFAULT_CATEGORIES: list[dict] = [
    # Comida y salir
    {"name": "Supermercado", "emoji": "🛒", "color": "#16A34A", "kind": "gasto", "group": "Comida y salir"},
    {"name": "Restaurantes y bares", "emoji": "🍽️", "color": "#EA580C", "kind": "gasto", "group": "Comida y salir"},
    {"name": "Comida a domicilio", "emoji": "🛵", "color": "#F59E0B", "kind": "gasto", "group": "Comida y salir"},
    {"name": "Fiestas", "emoji": "🎉", "color": "#C026D3", "kind": "gasto", "group": "Comida y salir"},
    {"name": "Tabaco", "emoji": "🚬", "color": "#92400E", "kind": "gasto", "group": "Comida y salir"},
    # Moverse
    {"name": "Transporte", "emoji": "🚇", "color": "#2563EB", "kind": "gasto", "group": "Moverse"},
    {"name": "Viajes", "emoji": "✈️", "color": "#0D9488", "kind": "gasto", "group": "Moverse"},
    # Casa y facturas (lo fijo de cada mes)
    {"name": "Casa y facturas", "emoji": "🏠", "color": "#4F46E5", "kind": "gasto", "group": "Casa y facturas"},
    {"name": "Suscripciones", "emoji": "🔁", "color": "#7C3AED", "kind": "gasto", "group": "Casa y facturas"},
    # Compras y personal
    {"name": "Compras", "emoji": "🛍️", "color": "#DB2777", "kind": "gasto", "group": "Compras y personal"},
    {"name": "Salud y cuidado personal", "emoji": "💊", "color": "#DC2626", "kind": "gasto", "group": "Compras y personal"},
    {"name": "Gimnasio y deporte", "emoji": "🏋️", "color": "#059669", "kind": "gasto", "group": "Compras y personal"},
    {"name": "Formación", "emoji": "📚", "color": "#65A30D", "kind": "gasto", "group": "Compras y personal"},
    # Ocio
    {"name": "Ocio y cultura", "emoji": "🎬", "color": "#CA8A04", "kind": "gasto", "group": "Ocio"},
    {"name": "Apuestas y juego", "emoji": "🎰", "color": "#B91C1C", "kind": "gasto", "group": "Ocio"},
    # Dinero
    {"name": "Transferencias", "emoji": "↔️", "color": "#71717A", "kind": "gasto", "group": "Dinero"},
    {"name": "Cajero / Efectivo", "emoji": "💵", "color": "#64748B", "kind": "gasto", "group": "Dinero"},
    {"name": "Comisiones e impuestos", "emoji": "🏛️", "color": "#475569", "kind": "gasto", "group": "Dinero"},
    {"name": "Otros", "emoji": "❓", "color": "#9CA3AF", "kind": "gasto", "group": "Dinero"},
    # Entradas
    {"name": "Nómina / Ingresos", "emoji": "💰", "color": "#15803D", "kind": "ingreso", "group": "Entradas"},
    {"name": "Bizum y reembolsos", "emoji": "↩️", "color": "#22C55E", "kind": "ingreso", "group": "Entradas"},
    # No cuentan ni como gasto ni como ingreso
    {"name": "Entre mis cuentas", "emoji": "🔄", "color": "#94A3B8", "kind": "traspaso", "group": "Entre cuentas"},
    {"name": "Ahorro e inversión", "emoji": "📈", "color": "#0F766E", "kind": "traspaso", "group": "Entre cuentas"},
]

# Categorías antiguas que se juntan en otra (sus movimientos, reglas y límites pasan a la nueva).
MERGES: dict[str, str] = {
    "Combustible": "Transporte",
    "Vivienda y suministros": "Casa y facturas",
    "Telefonía e internet": "Casa y facturas",
    "Seguros": "Casa y facturas",
    "Tecnología y software": "Suscripciones",
    "Compras y ropa": "Compras",
    "Hogar": "Compras",
    "Regalos": "Compras",
    "Salud y farmacia": "Salud y cuidado personal",
    "Cuidado personal": "Salud y cuidado personal",
    "Impuestos y tasas": "Comisiones e impuestos",
    "Comisiones e intereses": "Comisiones e impuestos",
}

_ORDER = {c["name"]: i for i, c in enumerate(DEFAULT_CATEGORIES)}


def catalog_info(name: str) -> tuple[int, str]:
    """(posición, grupo) de una categoría del catálogo; las tuyas van al final, en «Tuyas»."""
    for c in DEFAULT_CATEGORIES:
        if normalize(c["name"]) == normalize(name):
            return _ORDER[c["name"]], c["group"]
    return 1000, "Tuyas"


# Reglas por defecto: (categoría, [palabras clave]). Buscan palabras enteras en el concepto
# y el comercio, sin acentos ni mayúsculas. Las categorías más concretas van con más
# prioridad (SPECIFIC) para ganar a las genéricas.
DEFAULT_RULES: list[tuple[str, list[str]]] = [
    ("Supermercado", ["mercadona", "carrefour", "lidl", "dia", "supermercados dia", "consum", "alcampo",
                      "eroski", "aldi", "supercor", "hipercor", "bonpreu", "bon preu", "condis", "caprabo",
                      "ahorramas", "supermercado", "supermercat", "esclat", "spar", "coviran", "family cash",
                      "bonarea", "ametller origen", "veritas", "sorli", "plusfresc", "carrefour express",
                      "el corte ingles supermercado", "lupa", "masymas", "froiz", "gadis", "simply", "fruteria",
                      "carniceria", "panaderia", "forn", "fleca", "pescaderia"]),
    ("Restaurantes y bares", ["restaurante", "restaurant", "bar", "cafeteria", "cafe", "mcdonald", "mcdonalds",
                              "burger king", "kfc", "telepizza", "dominos", "starbucks", "pizzeria", "taberna",
                              "braseria", "kebab", "doner", "foster", "goiko", "100 montaditos", "tgb",
                              "vips", "ginos", "udon", "sushi", "tapas", "cerveceria", "granja", "brunch",
                              "taqueria", "pans company", "rodilla", "five guys", "taco bell", "popeyes",
                              "tim hortons", "costa coffee", "la tagliatella", "frankfurt", "bodega", "llaollao"]),
    ("Comida a domicilio", ["glovo", "just eat", "justeat", "uber eats", "uber *eats", "ubereats", "deliveroo", "too good to go"]),
    ("Fiestas", ["discoteca", "disco", "pub", "cocteleria", "cocktail", "nightclub", "sala apolo",
                 "razzmatazz", "opium", "pacha", "sutton", "shoko", "otto zutz", "bling bling",
                 "catwalk", "marula", "jamboree", "elrow", "xceed", "fourvenues", "ticketfiesta",
                 "copas", "fiesta", "festa", "boite"]),
    ("Tabaco", ["estanco", "estanc", "tabacos", "tabac", "tabaco", "expendeduria", "expend", "expendiduria",
                "vapeo", "vaper", "iqos", "logista"]),
    ("Transporte", ["uber", "cabify", "bolt", "freenow", "free now", "taxi", "renfe", "rodalies", "metro", "emt",
                    "tmb", "fgc", "tram", "bus", "alsa", "blablacar", "bicing", "ouigo", "iryo", "moventis",
                    "sagales", "t-casual", "t casual", "t-usual", "parking", "aparcamiento", "saba",
                    "empark", "telpark", "bsm", "autopista", "peaje", "via-t", "via t", "acciona", "cooltra",
                    "yego", "lime", "voi"]),
    ("Transporte", ["repsol", "cepsa", "moeve", "galp", "bp", "shell", "petronor", "gasolinera", "carburante",
                     "estacion de servicio", "ballenoil", "plenoil", "petroprix", "bonarea gasolinera", "avia",
                     "esclatoil", "meroil", "ionity", "tesla supercharger"]),
    ("Casa y facturas", ["endesa", "iberdrola", "naturgy", "holaluz", "aigues", "aigues de barcelona",
                                "canal de isabel", "agbar", "agua", "gas natural", "totalenergies", "octopus",
                                "som energia", "factor energia", "repsol luz", "alquiler", "lloguer", "arrendamiento",
                                "comunidad de propietarios", "comunitat", "fincas", "inmobiliaria", "hipoteca"]),
    ("Casa y facturas", ["movistar", "telefonica", "vodafone", "orange", "yoigo", "masmovil", "pepephone",
                              "digi", "o2", "jazztel", "lowi", "simyo", "finetwork", "avatel", "adamo", "parlem"]),
    ("Suscripciones", ["netflix", "spotify", "hbo", "disney", "disney plus", "amazon prime", "prime video",
                       "primevideo", "youtube premium", "youtube", "apple.com/bill", "apple com bill", "icloud",
                       "apple music", "apple tv", "google one", "google storage", "dropbox", "patreon", "twitch",
                       "dazn", "movistar plus", "filmin", "skyshowtime", "crunchyroll", "audible", "kindle unlimited",
                       "tidal", "deezer", "duolingo", "onlyfans", "xbox game pass", "playstation plus", "ps plus",
                       "nintendo online", "tinder", "bumble", "hinge"]),
    ("Suscripciones", ["openai", "chatgpt", "anthropic", "claude.ai", "claude", "github", "vercel",
                               "supabase", "cursor", "jetbrains", "aws", "amazon web services", "google cloud",
                               "gcp", "azure", "microsoft", "digitalocean", "hetzner", "ovh", "namecheap", "godaddy",
                               "dondominio", "ionos", "hostinger", "cloudflare", "figma", "notion", "canva",
                               "adobe", "midjourney", "perplexity", "replit", "netlify", "railway",                                "heroku", "n8n", "zapier", "make.com", "elevenlabs", "runway", "copilot",
                               "apple developer", "google play", "1password", "bitwarden", "nordvpn", "expressvpn",
                               "proton", "setapp", "raycast"]),
    ("Casa y facturas", ["seguro", "seguros", "mapfre", "allianz", "axa", "mutua", "mutua madrilena", "linea directa",
                 "generali", "zurich", "reale", "catalana occidente", "santalucia", "ocaso", "sanitas", "adeslas",
                 "dkv", "asisa", "cigna", "fiatc"]),
    ("Comisiones e impuestos", ["agencia tributaria", "aeat", "hacienda", "ayuntamiento", "ajuntament", "ibi",
                           "tasa", "taxa", "dgt", "multa", "seguridad social", "tgss", "autonomos",
                           "generalitat", "notaria", "registro"]),
    ("Compras", ["amazon", "amzn", "amazon marketplace", "aliexpress", "shein", "temu", "zara", "pull&bear",
                        "pull and bear", "bershka", "stradivarius", "massimo dutti", "mango", "primark", "h&m",                         "uniqlo", "nike", "adidas", "jd sports", "foot locker", "snipes", "el corte ingles",
                        "mediamarkt", "media markt", "pccomponentes", "fnac", "apple store", "worten", "vinted",
                        "wallapop", "zalando", "asos", "lefties", "springfield", "cortefiel", "kiabi", "decimas",
                        "sprinter", "zapateria", "joyeria", "pandora", "tous", "miravia", "ebay"]),
    ("Compras", ["ikea", "leroy merlin", "bauhaus", "bricomart", "brico depot", "bricodepot", "ferreteria",
               "jysk", "maisons du monde", "zara home", "action", "tiger", "flying tiger", "kave home",
               "conforama", "sklum", "lavanderia", "tintoreria", "drogueria"]),
    ("Salud y cuidado personal", ["farmacia", "parafarmacia", "clinica", "dentista", "dental", "hospital",
                          "optica", "opticalia", "general optica", "multiopticas", "fisioterapia", "fisio",
                          "psicologo", "veterinario", "laboratorio", "medico", "quiron", "teknon", "doctoralia",
                          "promofarma", "atida"]),
    ("Salud y cuidado personal", ["peluqueria", "perruqueria", "barberia", "barber", "barbershop", "estetica", "manicura",
                          "unas", "depilacion", "druni", "primor", "sephora", "douglas", "rituals", "kiko",
                          "perfumeria", "if perfumeria", "spa", "masaje", "tattoo", "tatuaje"]),
    ("Gimnasio y deporte", ["gym", "gimnasio", "gimnas", "fitness", "dir", "basic-fit", "basic fit", "mcfit",
                            "anytime fitness", "holmes place", "viva gym", "vivagym", "synergym", "altafit",
                            "fitness park", "crossfit", "padel", "playtomic", "decathlon", "boxeo", "yoga",
                            "pilates", "piscina", "club de tenis", "nike run", "strava"]),
    ("Ocio y cultura", ["cine", "cinesa", "yelmo", "ocine", "kinepolis", "teatro", "teatre", "museo", "museu",
                        "casa del libro", "libreria", "llibreria", "steam", "playstation", "nintendo", "xbox",
                        "epic games", "riot", "concierto", "entradas", "ticketmaster", "entradas.com",                         "eventbrite", "atrapalo", "bowling", "escape room", "karting", "zoo",
                        "aquarium", "portaventura", "tibidabo", "camp nou", "spotify tickets", "fever"]),
    ("Viajes", ["ryanair", "vueling", "iberia", "air europa", "easyjet", "volotea", "wizz", "binter", "lufthansa",
                "klm", "air france", "booking", "booking.com", "airbnb", "hotel", "hostal", "hostel", "expedia",
                "edreams", "skyscanner", "trivago", "rumbo", "logitravel", "aena", "aeropuerto", "duty free",
                "hertz", "avis", "europcar", "sixt", "goldcar", "centauro", "balearia", "trasmediterranea"]),
    ("Formación", ["udemy", "coursera", "platzi", "domestika", "masterclass", "academia", "autoescuela",
                   "universidad", "universitat", "uoc", "uned", "matricula", "curso", "escuela", "escola",
                   "colegio", "linkedin learning", "codecademy", "frontend masters", "egghead", "oreilly"]),
    ("Compras", ["regalo", "floristeria", "interflora", "smartbox", "wonderbox", "donacion",
                 "unicef", "cruz roja", "caritas", "medicos sin fronteras", "gofundme"]),
    ("Apuestas y juego", ["bet365", "codere", "sportium", "bwin", "william hill", "pokerstars", "luckia",
                          "betfair", "casino", "casino barcelona", "retabet", "kirolbet", "marca apuestas",
                          "loterias y apuestas", "loterias", "selae", "bingo", "apuesta", "apuestas",
                          "tragaperras", "leovegas", "betway", "winamax"]),
    ("Cajero / Efectivo", ["cajero", "reintegro", "retirada efectivo", "disposicion efectivo", "cash withdrawal",
                           "atm withdrawal", "retirada en cajero"]),
    ("Comisiones e impuestos", ["comision", "intereses", "mantenimiento cuenta", "cuota tarjeta",
                                "plan fee", "revolut premium", "revolut plus", "revolut metal", "revolut ultra",
                                "fx fee", "exchange fee", "cuota mantenimiento", "descubierto"]),
    ("Nómina / Ingresos", ["nomina", "salario", "sueldo", "salary", "payroll", "paga extra",
                           "devoluciones tributarias", "devolucion de la renta",
                           "prestacion", "sepe", "pension", "honorarios", "factura cobrada"]),
    ("Bizum y reembolsos", ["devolucion", "reembolso", "refund", "abono", "reintegro compra", "cashback",
                            "bizum recibido", "bizum de", "payment from"]),
    ("Ahorro e inversión", ["trade republic", "myinvestor", "indexa", "indexa capital", "degiro", "interactive brokers",
                            "ibkr", "etoro", "binance", "coinbase", "kraken", "bit2me", "finizens", "inbestme",
                            "revolut savings", "savings vault", "hucha", "plan de pensiones", "fondo de inversion",
                            "deposito", "cuenta ahorro", "to pocket", "from pocket", "pocket", "vault"]),
    ("Entre mis cuentas", ["top-up", "top up", "topup", "recarga revolut", "revolut", "revolut ltd",
                           "revolut bank", "transferencia propia", "traspaso propio", "entre cuentas",
                           "exchanged to", "exchanged from"]),
    # Sin "bizum": los Bizum a personas los clasificas tú, y los pagos a comercios por
    # Bizum se clasifican por el comercio, no por el medio de pago.
    ("Transferencias", ["transferencia", "traspaso", "transfer"]),
]

# Categorías concretas: sus reglas ganan a las genéricas («fiesta» antes que «bar»).
SPECIFIC = {"Comida a domicilio", "Fiestas", "Tabaco", "Apuestas y juego", "Ahorro e inversión",
            "Entre mis cuentas", "Gimnasio y deporte", "Bizum y reembolsos", "Comisiones e impuestos", "Viajes"}
PRIORITY_SPECIFIC = 450
PRIORITY_DEFAULT = 500

# Código de actividad del comercio (MCC, ISO 18245) que manda el banco con los pagos con
# tarjeta. Se usa si ninguna regla de texto casa. Rangos inclusivos.
MCC_RANGES: list[tuple[int, int, str]] = [
    (3000, 3350, "Viajes"), (3351, 3500, "Viajes"), (3501, 3999, "Viajes"),
    (4011, 4131, "Transporte"), (4111, 4111, "Transporte"), (4121, 4121, "Transporte"),
    (4411, 4411, "Viajes"), (4457, 4468, "Ocio y cultura"), (4511, 4582, "Viajes"),
    (4722, 4722, "Viajes"), (4784, 4784, "Transporte"), (4789, 4789, "Transporte"),
    (4812, 4816, "Casa y facturas"), (4899, 4899, "Suscripciones"), (4900, 4900, "Casa y facturas"),
    (5200, 5261, "Compras"), (5300, 5310, "Supermercado"), (5311, 5311, "Compras"),
    (5331, 5331, "Compras"), (5411, 5411, "Supermercado"), (5422, 5499, "Supermercado"),
    (5511, 5599, "Transporte"), (5541, 5542, "Transporte"), (5552, 5552, "Transporte"),
    (5611, 5699, "Compras"), (5712, 5719, "Compras"), (5722, 5722, "Compras"),
    (5732, 5735, "Compras"), (5811, 5811, "Restaurantes y bares"), (5812, 5812, "Restaurantes y bares"),
    (5813, 5813, "Fiestas"), (5814, 5814, "Restaurantes y bares"), (5815, 5818, "Suscripciones"),
    (5912, 5912, "Salud y cuidado personal"), (5940, 5941, "Gimnasio y deporte"), (5942, 5943, "Ocio y cultura"),
    (5944, 5950, "Compras"), (5992, 5992, "Compras"), (5993, 5993, "Tabaco"),
    (5945, 5945, "Ocio y cultura"), (5977, 5977, "Salud y cuidado personal"), (5999, 5999, "Compras"),
    (6010, 6011, "Cajero / Efectivo"), (6300, 6399, "Casa y facturas"), (7011, 7012, "Viajes"),
    (7032, 7033, "Viajes"), (7230, 7230, "Salud y cuidado personal"), (7297, 7298, "Salud y cuidado personal"),
    (7372, 7372, "Suscripciones"), (7512, 7519, "Viajes"), (7523, 7523, "Transporte"),
    (7832, 7841, "Ocio y cultura"), (7922, 7922, "Ocio y cultura"), (7929, 7929, "Fiestas"),
    (7941, 7941, "Ocio y cultura"), (7991, 7999, "Ocio y cultura"), (7997, 7997, "Gimnasio y deporte"),
    (7995, 7995, "Apuestas y juego"), (8011, 8099, "Salud y cuidado personal"), (8211, 8299, "Formación"),
    (8398, 8398, "Compras"), (9211, 9399, "Comisiones e impuestos"),
]


def mcc_category(mcc: str | None) -> str | None:
    try:
        code = int(str(mcc or "").strip())
    except ValueError:
        return None
    # El último rango que casa gana (los concretos van después de los amplios).
    found = None
    for lo, hi, name in MCC_RANGES:
        if lo <= code <= hi:
            found = name
    return found


def strip_accents(text: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", text) if unicodedata.category(c) != "Mn")


def normalize(text: str) -> str:
    return strip_accents((text or "").lower()).strip()


def seed_categories_and_rules(session: Session) -> None:
    """Crea las categorías y reglas por defecto y las pone al día cuando cambia el catálogo."""
    if session.query(db.Category).count() == 0:
        for c in DEFAULT_CATEGORIES:
            session.add(db.Category(is_system=True, **_fields(c)))
        session.flush()
    _upgrade_default_rules(session)
    session.commit()
    upgrade_catalog(session)


def _catalog_is_current(stored: str | None) -> bool:
    """La versión guardada es la de este código o una posterior. Las versiones son fechas y
    solo avanzan: un despliegue antiguo que siga vivo (cada uno de Vercel tiene su URL fija)
    nunca deshace el catálogo de uno nuevo. Lo que no es una fecha cuenta como antiguo."""
    try:
        return date.fromisoformat(stored or "") >= date.fromisoformat(CATALOG_VERSION)
    except ValueError:
        return False


def upgrade_catalog(session: Session, force: bool = False) -> bool:
    """Añade las categorías del catálogo que falten (por nombre) y rehace las reglas por
    defecto. Tus reglas aprendidas y tus categorías no se tocan. Después reclasifica lo
    pendiente y lo automático. Solo trabaja si la versión guardada es anterior a
    CATALOG_VERSION (nunca hacia atrás)."""
    row = session.get(db.Setting, "catalogo")
    if row is not None and _catalog_is_current(row.value) and not force:
        return False
    _merge_old_categories(session)
    existing = {normalize(c.name): c for c in session.query(db.Category).all()}
    for c in DEFAULT_CATEGORIES:
        cat = existing.get(normalize(c["name"]))
        if cat is None:
            cat = db.Category(is_system=True, **_fields(c))
            session.add(cat)
            existing[normalize(c["name"])] = cat
        elif cat.is_system:
            cat.color, cat.emoji, cat.kind = c["color"], c["emoji"], c["kind"]
    session.flush()
    session.query(db.Rule).filter(db.Rule.is_learned.is_(False)).delete(synchronize_session=False)
    for cat_name, keywords in DEFAULT_RULES:
        cat = existing.get(normalize(cat_name))
        if cat is None:
            continue
        prio = PRIORITY_SPECIFIC if cat_name in SPECIFIC else PRIORITY_DEFAULT
        for kw in dict.fromkeys(normalize(k) for k in keywords):
            session.add(db.Rule(pattern=kw, match_type="word", field="texto", category_id=cat.id,
                                priority=prio, is_learned=False))
    if row is None:
        session.add(db.Setting(key="catalogo", value=CATALOG_VERSION))
    else:
        row.value = CATALOG_VERSION
    session.commit()
    # Lo que va a tu nombre es un traspaso aunque lo hubieras clasificado a mano.
    own = _category_by_name(session, "Entre mis cuentas")
    if own and owner_names():
        for t in session.query(db.Transaction).filter(
            (db.Transaction.category_id.is_(None)) | (db.Transaction.category_id != own)
        ).all():
            if is_own_transfer(t.description, t.counterparty, t.amount):
                t.category_id, t.status = own, "auto"
        session.commit()
    reclassify_auto(session)
    reclassify_pending(session)
    return True


def _fields(c: dict) -> dict:
    return {k: v for k, v in c.items() if k != "group"}


def _merge_old_categories(session: Session) -> None:
    """Junta las categorías antiguas en las nuevas (MERGES): movimientos, reglas aprendidas y
    límite pasan a la nueva y la antigua desaparece. Si la nueva aún no existe, se renombra."""
    by_name = {normalize(c.name): c for c in session.query(db.Category).all()}
    for old_name, new_name in MERGES.items():
        old = by_name.get(normalize(old_name))
        if old is None:
            continue
        new = by_name.get(normalize(new_name))
        if new is None:
            old.name = new_name
            by_name.pop(normalize(old_name))
            by_name[normalize(new_name)] = old
            continue
        session.query(db.Transaction).filter_by(category_id=old.id).update(
            {db.Transaction.category_id: new.id}, synchronize_session=False)
        session.query(db.Rule).filter_by(category_id=old.id, is_learned=True).update(
            {db.Rule.category_id: new.id}, synchronize_session=False)
        session.query(db.Rule).filter_by(category_id=old.id).delete(synchronize_session=False)
        session.query(db.BudgetAlert).filter_by(category_id=old.id).delete(synchronize_session=False)
        if old.budget_mode and not new.budget_mode:
            new.budget_mode, new.budget_value = old.budget_mode, old.budget_value
        session.delete(old)
        by_name.pop(normalize(old_name))
        session.flush()


def classification_context(session: Session) -> dict:
    """Reglas y categorías leídas UNA vez para clasificar muchos movimientos seguidos
    (reclasificar, sincronizar, importar): sin esto, cada movimiento releía las ~750 reglas,
    y contra Supabase eso son decenas de segundos."""
    return {
        "rules": session.query(db.Rule).order_by(db.Rule.priority.asc(), db.Rule.id.asc()).all(),
        "cats": {normalize(c.name): c.id for c in session.query(db.Category).all()},
    }


def _category_by_name(session: Session, name: str, ctx: dict | None = None) -> int | None:
    if ctx is not None:
        return ctx["cats"].get(normalize(name))
    for c in session.query(db.Category).all():
        if normalize(c.name) == normalize(name):
            return c.id
    return None


def _upgrade_default_rules(session: Session) -> None:
    """Arregla las reglas por defecto de bases de datos creadas con versiones anteriores.

    Antes eran "contains" y, como normalize() quita el espacio final, "bar " se quedaba en
    "bar" y casaba con "Barcelona" (y "dia " con "Lidia"). Ahora buscan palabras enteras.
    Además, "bizum" ya no es una regla: los Bizum a personas los clasificas tú.
    """
    defaults = session.query(db.Rule).filter(db.Rule.is_learned.is_(False))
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


def owner_names() -> list[str]:
    """Tus nombres (OWNER_NAMES): lo que se mueve entre cuentas a tu nombre es un traspaso."""
    from .config import get_settings

    return [normalize(n) for n in (get_settings().owner_names or "").split(",") if len(normalize(n)) >= 3]


def is_own_transfer(description: str, counterparty: str, amount: float | None = None) -> bool:
    """¿Dinero entre tus cuentas? Tu nombre en el concepto («ABONO TRANSFERENCIA DE <tu nombre>…»,
    «To <tu nombre>…») lo dice. Tu nombre solo en la contraparte vale para lo que sale (pagas a una
    cuenta tuya), pero no para lo que entra: ahí algunos bancos ponen al receptor (tú), y una
    nómina parecía un traspaso."""
    desc = normalize(description)
    if re.match(r"^(?:anul\.?\s*)?(?:compra tarj|card payment)", desc):
        return False  # un pago con tarjeta nunca es un traspaso, aunque salga tu nombre
    names = owner_names()
    if any(_word_re(n).search(desc) for n in names):
        return True
    if amount is not None and amount > 0:
        return False
    return any(_word_re(n).search(normalize(counterparty)) for n in names)


def classify(
    session: Session, description: str, counterparty: str, amount: float | None = None,
    mcc: str | None = None, ctx: dict | None = None,
) -> int | None:
    """Devuelve el id de categoría o None si queda pendiente.

    Orden: traspasos a tu nombre → Bizum a personas (pendientes) → reglas por prioridad
    (100 = aprendidas, 450 = concretas, 500 = generales) → Bizum recibidos → código MCC.
    """
    if is_own_transfer(description, counterparty, amount):
        return _category_by_name(session, "Entre mis cuentas", ctx)
    if is_personal_bizum(description, counterparty, amount):
        return None
    texto = normalize(f"{counterparty} {description}")
    comercio = normalize(counterparty)

    rules = ctx["rules"] if ctx is not None else (
        session.query(db.Rule).order_by(db.Rule.priority.asc(), db.Rule.id.asc()).all())
    for rule in rules:
        if _rule_matches(rule, texto, comercio):
            return rule.category_id
    # Un Bizum que te mandan suele ser tu parte de algo pagado a medias.
    if amount is not None and amount > 0 and _BIZUM.search(texto):
        return _category_by_name(session, "Bizum y reembolsos", ctx)
    by_mcc = mcc_category(mcc)
    if by_mcc:
        return _category_by_name(session, by_mcc, ctx)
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
    ctx = classification_context(session)
    for txn in session.query(db.Transaction).filter(db.Transaction.status == "pendiente").all():
        category_id = classify(session, txn.description, txn.counterparty, txn.amount, txn.mcc, ctx)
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
    ctx = classification_context(session)
    for txn in session.query(db.Transaction).filter(db.Transaction.status == "auto").all():
        category_id = classify(session, txn.description, txn.counterparty, txn.amount, txn.mcc, ctx)
        if category_id != txn.category_id:
            txn.category_id = category_id
            txn.status = "pendiente" if category_id is None else "auto"
            changed += 1
    session.commit()
    return changed
