"""Importador de extractos CSV (Sabadell, Revolut y genéricos).

Detecta automáticamente:
  - el separador (coma o punto y coma),
  - las columnas de fecha, concepto e importe (en español o inglés),
  - el formato de número (europeo "1.234,56" o anglosajón "1,234.56"),
  - importe en una sola columna o en columnas separadas de cargo/abono.
"""

from __future__ import annotations

import csv
import io
import unicodedata
from dataclasses import dataclass
from datetime import date, datetime

DATE_FORMATS = [
    "%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d/%m/%y", "%d-%m-%y",
    "%Y/%m/%d", "%d.%m.%Y", "%m/%d/%Y",
]

DATE_KEYS = ["fecha valor", "fecha", "date", "completed", "started", "data"]
DESC_KEYS = ["concepto", "descripcion", "description", "concept", "detalle", "movimiento", "referencia"]
AMOUNT_KEYS = ["importe", "amount", "imported", "cantidad"]
DEBIT_KEYS = ["cargo", "debe", "debit", "salida", "gasto"]
CREDIT_KEYS = ["abono", "haber", "credit", "entrada", "ingreso"]
PARTY_KEYS = ["beneficiario", "ordenante", "merchant", "comercio", "name", "payee", "contrapartida"]


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFD", str(s or "").lower())
    return "".join(c for c in s if unicodedata.category(c) != "Mn").strip()


def parse_amount(raw) -> float | None:
    s = str(raw or "").strip().replace("€", "").replace("eur", "").replace("EUR", "").replace(" ", "")
    if not s:
        return None
    neg = s.startswith("-") or s.startswith("(")
    s = s.replace("(", "").replace(")", "").lstrip("+-")
    if "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")  # europeo
        else:
            s = s.replace(",", "")  # comas de millar
    elif "," in s:
        s = s.replace(",", ".")
    try:
        val = float(s)
    except ValueError:
        return None
    return -val if neg else val


def parse_date(raw) -> date | None:
    s = str(raw or "").strip()
    s = s.replace("T", " ").split(" ")[0]
    for f in DATE_FORMATS:
        try:
            return datetime.strptime(s, f).date()
        except ValueError:
            continue
    return None


def _find(headers_norm: list[str], keys: list[str]) -> int | None:
    # coincidencia exacta primero, luego por "contiene"
    for k in keys:
        for i, h in enumerate(headers_norm):
            if h == k:
                return i
    for k in keys:
        for i, h in enumerate(headers_norm):
            if k in h:
                return i
    return None


@dataclass
class ParsedRow:
    booking_date: date | None
    description: str
    counterparty: str
    amount: float


@dataclass
class ParseResult:
    rows: list[ParsedRow]
    total_lines: int
    errors: list[str]


def _sniff_delimiter(sample: str) -> str:
    try:
        return csv.Sniffer().sniff(sample, delimiters=";,\t").delimiter
    except csv.Error:
        # heurística: el que más aparezca en la cabecera
        first = sample.splitlines()[0] if sample.splitlines() else ""
        return ";" if first.count(";") >= first.count(",") else ","


def parse_csv(content: bytes) -> ParseResult:
    text = content.decode("utf-8-sig", errors="replace")
    # algunos bancos ponen líneas de cabecera antes de la tabla: buscamos la
    # primera línea que parezca cabecera (varias columnas con palabras clave).
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        return ParseResult([], 0, ["El archivo está vacío."])

    delim = _sniff_delimiter("\n".join(lines[:5]))

    header_idx = 0
    for i, ln in enumerate(lines[:15]):
        cells = [_norm(c) for c in ln.split(delim)]
        joined = " ".join(cells)
        if any(k in joined for k in DATE_KEYS) and (
            any(k in joined for k in AMOUNT_KEYS + DEBIT_KEYS + CREDIT_KEYS)
        ):
            header_idx = i
            break

    reader = csv.reader(io.StringIO("\n".join(lines[header_idx:])), delimiter=delim)
    table = list(reader)
    if not table:
        return ParseResult([], 0, ["No se encontraron filas."])

    headers = table[0]
    hn = [_norm(h) for h in headers]

    i_date = _find(hn, DATE_KEYS)
    i_desc = _find(hn, DESC_KEYS)
    i_amount = _find(hn, AMOUNT_KEYS)
    i_debit = _find(hn, DEBIT_KEYS)
    i_credit = _find(hn, CREDIT_KEYS)
    i_party = _find(hn, PARTY_KEYS)

    errors: list[str] = []
    if i_date is None:
        errors.append("No se encontró una columna de fecha.")
    if i_amount is None and i_debit is None and i_credit is None:
        errors.append("No se encontró una columna de importe (ni cargo/abono).")
    if errors:
        return ParseResult([], len(table) - 1, errors)

    rows: list[ParsedRow] = []
    for raw in table[1:]:
        if not any(c.strip() for c in raw):
            continue

        def cell(idx: int | None) -> str:
            return raw[idx].strip() if idx is not None and idx < len(raw) else ""

        d = parse_date(cell(i_date))
        desc = cell(i_desc) or cell(i_party)
        party = cell(i_party)

        if i_amount is not None:
            amount = parse_amount(cell(i_amount))
        else:
            debit = parse_amount(cell(i_debit)) or 0.0
            credit = parse_amount(cell(i_credit)) or 0.0
            # el cargo resta aunque venga en positivo
            amount = credit - abs(debit)

        if amount is None:
            continue
        rows.append(ParsedRow(booking_date=d, description=desc, counterparty=party, amount=amount))

    return ParseResult(rows=rows, total_lines=len(table) - 1, errors=[])
