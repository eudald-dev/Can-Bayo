from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    emoji: str
    color: str
    kind: str
    uso: int = 0  # nº de movimientos con esta categoría (para ordenar por uso)
    is_system: bool = False  # las del sistema no se pueden borrar


class MonthTotal(BaseModel):
    mes: str  # "YYYY-MM"
    gastos: float
    ingresos: float


class CategoryIn(BaseModel):
    name: str
    emoji: str = ""
    color: str = "#888888"
    kind: str = "gasto"


class AccountOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    iban: str
    name: str
    institution_name: str
    currency: str
    balance: float
    last_synced_at: datetime | None


class TransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    account_id: str
    booking_date: date | None
    amount: float
    currency: str
    description: str
    counterparty: str
    bank_status: str
    status: str
    category_id: int | None
    category: CategoryOut | None = None


class AssignIn(BaseModel):
    category_id: int
    learn: bool = True  # crear regla para la próxima vez


class InstitutionOut(BaseModel):
    id: str
    name: str
    logo: str = ""


class ConnectIn(BaseModel):
    institution_id: str
    institution_name: str = ""


class ConnectOut(BaseModel):
    requisition_id: str
    link: str


class DashboardCategory(BaseModel):
    category_id: int | None
    category_name: str
    emoji: str
    color: str
    total: float
    count: int


class DashboardOut(BaseModel):
    desde: date | None
    hasta: date | None
    total_gastos: float
    total_ingresos: float
    balance: float
    pendientes: int
    por_categoria: list[DashboardCategory]
