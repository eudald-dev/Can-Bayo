"""Carga datos de ejemplo para probar la app sin conectar ningún banco.

Uso:  python seed_demo.py
Crea una cuenta ficticia y varios movimientos (algunos se clasifican solos,
otros quedan en 'pendiente' para que pruebes la bandeja).
"""

from datetime import date, timedelta

from app import categorization as cat
from app import database as db

SAMPLE = [
    ("MERCADONA SA", "COMPRA MERCADONA", -42.15),
    ("Netflix", "NETFLIX.COM SUSCRIPCION", -13.99),
    ("REPSOL", "GASOLINERA REPSOL M-30", -55.00),
    ("", "BIZUM A JUAN CENA", -20.00),
    ("FERRETERIA EL TORNILLO", "PAGO TPV FERRETERIA", -18.40),
    ("MOVISTAR", "RECIBO MOVISTAR FIBRA", -49.90),
    ("", "TRANSFERENCIA NOMINA EMPRESA SL", 1850.00),
    ("GLOVO", "GLOVO APP PEDIDO", -24.30),
    ("", "PELUQUERIA LOLA", -15.00),
    ("CARREFOUR", "CARREFOUR EXPRESS", -31.75),
    ("", "CAJERO REINTEGRO EFECTIVO", -60.00),
    ("Spotify", "SPOTIFY P1", -10.99),
]


def main() -> None:
    db.init_db()
    with db.SessionLocal() as s:
        cat.seed_categories_and_rules(s)

        req = db.Requisition(
            id="demo-req", reference="demo", institution_id="SANDBOXFINANCE_SFIN0000",
            institution_name="Banco de pruebas", status="LN",
        )
        s.merge(req)
        acc = db.Account(
            id="demo-acc", requisition_id="demo-req", iban="ES0000000000000000000000",
            name="Cuenta corriente", institution_name="Banco de pruebas",
            currency="EUR", balance=1250.50,
        )
        s.merge(acc)
        s.commit()

        today = date.today()
        for i, (counter, desc, amount) in enumerate(SAMPLE):
            ext = f"demo-{i}"
            if s.query(db.Transaction).filter_by(account_id="demo-acc", external_id=ext).first():
                continue
            cid = cat.classify(s, desc, counter)
            s.add(db.Transaction(
                account_id="demo-acc", external_id=ext,
                booking_date=today - timedelta(days=i),
                amount=amount, currency="EUR", description=desc, counterparty=counter,
                bank_status="booked", category_id=cid,
                status="pendiente" if cid is None else "auto",
            ))
        s.commit()

        total = s.query(db.Transaction).count()
        pend = s.query(db.Transaction).filter_by(status="pendiente").count()
        print(f"OK: {total} movimientos cargados, {pend} en pendientes.")


if __name__ == "__main__":
    main()
