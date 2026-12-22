from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
    create_engine,
    inspect,
    text,
)
from sqlalchemy.orm import (
    DeclarativeBase,
    Mapped,
    mapped_column,
    relationship,
    sessionmaker,
)

from .config import get_settings

settings = get_settings()

def make_engine(url: str):
    """SQLite en local; Postgres (Supabase) en producción.

    Con Supabase se usa el pooler en modo transacción (puerto 6543), que no admite sentencias
    preparadas: `prepare_threshold=None` las desactiva en psycopg. Cada instancia serverless
    guarda como mucho 2 conexiones (el pooler reparte las reales)."""
    if url.startswith("sqlite"):
        return create_engine(url, connect_args={"check_same_thread": False}, pool_pre_ping=True)
    return create_engine(
        url, connect_args={"prepare_threshold": None}, pool_pre_ping=True,
        pool_size=2, max_overflow=0, pool_recycle=300,
    )


engine = make_engine(settings.sqlalchemy_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def _now() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class Requisition(Base):
    """Una autorización PSD2 con un banco (caduca a los ~90 días)."""

    __tablename__ = "requisitions"

    id: Mapped[str] = mapped_column(String, primary_key=True)  # id de GoCardless
    reference: Mapped[str] = mapped_column(String, index=True)
    institution_id: Mapped[str] = mapped_column(String)
    institution_name: Mapped[str] = mapped_column(String, default="")
    status: Mapped[str] = mapped_column(String, default="CR")  # CR, LN (linked), EX (expired)...
    link: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    # Caducidad del consentimiento (PSD2). Se calcula al enlazar.
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    accounts: Mapped[list["Account"]] = relationship(back_populates="requisition")


class Account(Base):
    __tablename__ = "accounts"

    id: Mapped[str] = mapped_column(String, primary_key=True)  # id de GoCardless
    requisition_id: Mapped[str] = mapped_column(ForeignKey("requisitions.id"))
    iban: Mapped[str] = mapped_column(String, default="")
    name: Mapped[str] = mapped_column(String, default="")
    owner_name: Mapped[str] = mapped_column(String, default="")
    institution_name: Mapped[str] = mapped_column(String, default="")
    currency: Mapped[str] = mapped_column(String, default="EUR")
    balance: Mapped[float] = mapped_column(Float, default=0.0)
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Mi dinero (RF-027, RN-011)
    balance_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)  # hora del saldo del banco
    alias: Mapped[str] = mapped_column(String, default="")  # nombre corto («Sabadell», «Revolut · florines»)
    include_in_total: Mapped[bool] = mapped_column(Boolean, default=True)
    manual_balance: Mapped[float | None] = mapped_column(Float, nullable=True)  # saldo de referencia (sin conexión)
    manual_balance_at: Mapped[date | None] = mapped_column(Date, nullable=True)  # día del saldo de referencia

    requisition: Mapped["Requisition"] = relationship(back_populates="accounts")
    transactions: Mapped[list["Transaction"]] = relationship(back_populates="account")


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String, unique=True)
    emoji: Mapped[str] = mapped_column(String, default="")
    color: Mapped[str] = mapped_column(String, default="#888888")
    kind: Mapped[str] = mapped_column(String, default="gasto")  # gasto | ingreso | traspaso
    is_system: Mapped[bool] = mapped_column(Boolean, default=False)
    # Límite mensual: "" (sin límite), "eur" (euros al mes) o "pct" (% de tus ingresos del mes)
    budget_mode: Mapped[str] = mapped_column(String, default="")
    budget_value: Mapped[float] = mapped_column(Float, default=0.0)


class Setting(Base):
    """Ajustes sueltos clave → valor (p. ej. la base de ingresos para los porcentajes)."""

    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String, primary_key=True)
    value: Mapped[str] = mapped_column(Text, default="")


class LoginAttempt(Base):
    """Intento de contraseña fallido (por IP), para frenar la fuerza bruta aunque haya muchas
    instancias serverless: el recuento vive en la base de datos, no en memoria."""

    __tablename__ = "login_attempts"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    ip: Mapped[str] = mapped_column(String, index=True)
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, index=True)


class PushSubscription(Base):
    """Un dispositivo que quiere avisos (Web Push). El mensaje viaja cifrado para él."""

    __tablename__ = "push_subscriptions"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    endpoint: Mapped[str] = mapped_column(Text, unique=True)
    p256dh: Mapped[str] = mapped_column(String)
    auth: Mapped[str] = mapped_column(String)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class BudgetAlert(Base):
    """Aviso ya dado (categoría, mes, nivel 80/100): cada umbral avisa una sola vez al mes."""

    __tablename__ = "budget_alerts"
    __table_args__ = (UniqueConstraint("category_id", "mes", "level", name="uq_budget_alert"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"))
    mes: Mapped[str] = mapped_column(String)  # "YYYY-MM"
    level: Mapped[int] = mapped_column()  # 80 | 100
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Rule(Base):
    """Regla de clasificación. Se crean solas cuando asignas un pendiente."""

    __tablename__ = "rules"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    pattern: Mapped[str] = mapped_column(String)  # texto a buscar (minúsculas)
    match_type: Mapped[str] = mapped_column(String, default="contains")  # contains | equals | regex
    field: Mapped[str] = mapped_column(String, default="texto")  # texto | comercio
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"))
    priority: Mapped[int] = mapped_column(default=100)
    is_learned: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Transaction(Base):
    __tablename__ = "transactions"
    __table_args__ = (UniqueConstraint("account_id", "external_id", name="uq_txn_external"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    account_id: Mapped[str] = mapped_column(ForeignKey("accounts.id"))
    external_id: Mapped[str] = mapped_column(String, index=True)  # transactionId del banco
    booking_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    value_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    amount: Mapped[float] = mapped_column(Float)  # negativo = gasto, positivo = ingreso
    currency: Mapped[str] = mapped_column(String, default="EUR")
    # En euros (RN-010): igual a `amount` si es EUR; con el cambio del BCE si no; nulo = sin cambio.
    amount_eur: Mapped[float | None] = mapped_column(Float, nullable=True)
    description: Mapped[str] = mapped_column(Text, default="")
    counterparty: Mapped[str] = mapped_column(String, default="")  # comercio / contraparte
    mcc: Mapped[str] = mapped_column(String, default="")  # merchant category code
    bank_status: Mapped[str] = mapped_column(String, default="booked")  # booked | pending (del banco)

    category_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"), nullable=True)
    # Estado de clasificación en NUESTRA app:
    #   pendiente  -> aún no asignado a categoría (lo asignas tú)
    #   auto       -> asignado automáticamente por una regla
    #   manual     -> asignado por ti
    status: Mapped[str] = mapped_column(String, default="pendiente", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    account: Mapped["Account"] = relationship(back_populates="transactions")
    category: Mapped["Category | None"] = relationship()


class FxRate(Base):
    """Cambio de referencia del BCE: unidades de `currency` por 1 € (RN-010). Datos públicos."""

    __tablename__ = "fx_rates"

    currency: Mapped[str] = mapped_column(String, primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    rate: Mapped[float] = mapped_column(Float)


class Notification(Base):
    """Centro de avisos (RF-029, RN-013): cada aviso, una vez por hecho (`dedupe_key`), haya
    llegado o no a algún dispositivo. Se guardan los últimos 200."""

    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    kind: Mapped[str] = mapped_column(String)
    dedupe_key: Mapped[str] = mapped_column(String, unique=True)
    title: Mapped[str] = mapped_column(String)
    body: Mapped[str] = mapped_column(Text, default="")
    url: Mapped[str] = mapped_column(String, default="/")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, index=True)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    pushed: Mapped[int] = mapped_column(default=0)


class DeletedTransaction(Base):
    """Movimiento que has borrado: no vuelve a entrar al sincronizar ni al importar, y se
    puede restaurar (`data` guarda el movimiento tal cual estaba)."""

    __tablename__ = "deleted_transactions"

    account_id: Mapped[str] = mapped_column(String, primary_key=True)
    external_id: Mapped[str] = mapped_column(String, primary_key=True)
    data: Mapped[str] = mapped_column(Text, default="{}")
    deleted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


def data_start(session) -> date | None:
    """Fecha desde la que se guardan movimientos (ajuste «inicio_datos»); antes, nada."""
    s = session.get(Setting, "inicio_datos")
    try:
        return date.fromisoformat(s.value) if s and s.value else None
    except ValueError:
        return None


def deleted_ids(session, account_id: str) -> set[str]:
    return {e for (e,) in session.query(DeletedTransaction.external_id).filter_by(account_id=account_id)}


class AuthState(Base):
    """`state` de una conexión bancaria en curso (protección anti-CSRF del redirect)."""

    __tablename__ = "auth_states"

    state: Mapped[str] = mapped_column(String, primary_key=True)
    aspsp_name: Mapped[str] = mapped_column(String, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    # Para qué es: "eb" (banco) o "casa:<proveedor>" (OAuth de un fabricante o de la música).
    purpose: Mapped[str] = mapped_column(String, default="eb")


# ---------------------------------------------------------------------------
# Casa: proveedores (fabricantes / música), aparatos, órdenes y escenas.
# Los JSON se guardan como texto para que valga igual en SQLite y en Postgres.
# ---------------------------------------------------------------------------
class ProviderConnection(Base):
    """Conexión con un fabricante o servicio. Las credenciales van CIFRADAS (casa/crypto.py)."""

    __tablename__ = "provider_connections"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    provider: Mapped[str] = mapped_column(String, unique=True)
    status: Mapped[str] = mapped_column(String, default="ok")  # ok | caducada | error
    credentials_enc: Mapped[str] = mapped_column(Text, default="")
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Device(Base):
    """Aparato descubierto en un proveedor, con su último estado normalizado."""

    __tablename__ = "devices"
    __table_args__ = (UniqueConstraint("provider", "external_id", name="uq_device_provider_ext"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    provider: Mapped[str] = mapped_column(String, index=True)
    external_id: Mapped[str] = mapped_column(String)
    kind: Mapped[str] = mapped_column(String)  # washer | dishwasher | tv | player
    name: Mapped[str] = mapped_column(String, default="")
    room: Mapped[str] = mapped_column(String, default="")
    capabilities: Mapped[str] = mapped_column(Text, default="{}")
    last_state: Mapped[str] = mapped_column(Text, default="{}")
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    online: Mapped[bool] = mapped_column(Boolean, default=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    notify_finish: Mapped[bool] = mapped_column(Boolean, default=True)
    sort_order: Mapped[int] = mapped_column(default=0)


class DeviceCommand(Base):
    """Orden enviada a un aparato (historial y confirmación: nunca se asume éxito)."""

    __tablename__ = "device_commands"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    device_id: Mapped[int] = mapped_column(ForeignKey("devices.id", ondelete="CASCADE"), index=True)
    action: Mapped[str] = mapped_column(String)
    params: Mapped[str] = mapped_column(Text, default="{}")
    source: Mapped[str] = mapped_column(String, default="app")  # app | panel | escena
    scene_id: Mapped[int | None] = mapped_column(nullable=True)
    status: Mapped[str] = mapped_column(String, default="enviando")  # enviando|confirmada|fallida|no_confirmada
    error_code: Mapped[str] = mapped_column(String, default="")
    requested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, index=True)
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Scene(Base):
    __tablename__ = "scenes"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String)
    icon: Mapped[str] = mapped_column(String, default="")
    steps: Mapped[str] = mapped_column(Text, default="[]")
    sort_order: Mapped[int] = mapped_column(default=0)


def _ensure_columns() -> list[str]:
    """Migración ligera: añade a las tablas existentes las columnas nuevas del modelo.

    create_all() crea las tablas que faltan, pero no toca las que ya existen. Así, si
    una versión nueva añade una columna, tu base de datos real se actualiza sola al
    arrancar (sin perder datos). Solo añade columnas; nunca borra ni cambia nada.
    """
    insp = inspect(engine)
    dialect = engine.dialect.name
    added: list[str] = []
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if not insp.has_table(table.name):
                continue
            existing = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in existing or col.primary_key:
                    continue
                ddl = f'ALTER TABLE "{table.name}" ADD COLUMN "{col.name}" {col.type.compile(dialect=engine.dialect)}'
                default = getattr(col.default, "arg", None) if col.default is not None else None
                if isinstance(default, bool):
                    ddl += " DEFAULT " + (("1" if default else "0") if dialect == "sqlite" else ("TRUE" if default else "FALSE"))
                elif isinstance(default, (int, float)):
                    ddl += f" DEFAULT {default}"
                elif isinstance(default, str):
                    ddl += " DEFAULT '" + default.replace("'", "''") + "'"
                conn.execute(text(ddl))
                added.append(f"{table.name}.{col.name}")
    return added


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
    _ensure_columns()
