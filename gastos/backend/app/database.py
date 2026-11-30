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

_connect_args = {}
if settings.database_url.startswith("sqlite"):
    _connect_args = {"check_same_thread": False}

engine = create_engine(settings.database_url, connect_args=_connect_args, pool_pre_ping=True)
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

    requisition: Mapped["Requisition"] = relationship(back_populates="accounts")
    transactions: Mapped[list["Transaction"]] = relationship(back_populates="account")


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String, unique=True)
    emoji: Mapped[str] = mapped_column(String, default="")
    color: Mapped[str] = mapped_column(String, default="#888888")
    kind: Mapped[str] = mapped_column(String, default="gasto")  # gasto | ingreso
    is_system: Mapped[bool] = mapped_column(Boolean, default=False)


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


class AuthState(Base):
    """`state` de una conexión bancaria en curso (protección anti-CSRF del redirect)."""

    __tablename__ = "auth_states"

    state: Mapped[str] = mapped_column(String, primary_key=True)
    aspsp_name: Mapped[str] = mapped_column(String, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
