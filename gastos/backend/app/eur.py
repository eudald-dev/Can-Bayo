"""Importes en euros al estilo de la app: «1.234,56 €», con «−» tipográfico."""


def eur(value: float, sign: bool = False) -> str:
    v = round(value or 0, 2)
    whole, dec = f"{abs(v):,.2f}".split(".")
    text = f"{whole.replace(',', '.')},{dec} €"
    if v < 0:
        return "−" + text
    return ("+" + text) if sign and v > 0 else text
