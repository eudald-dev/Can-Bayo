from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    emoji: str
    color: str
    kind: str
    uso: int = 0  # nº de movimientos con esta categoría (para ordenar por uso)
    is_system: bool = False  # las del sistema no se pueden borrar
    grupo: str = "Tuyas"  # grupo del catálogo, para enseñarlas ordenadas


class MonthTotal(BaseModel):
    mes: str  # "YYYY-MM"
    gastos: float
    ingresos: float


class CategoryIn(BaseModel):
    name: str
    emoji: str = ""
    color: str = "#888888"
    # traspaso = dinero que se mueve entre tus cuentas: no cuenta ni como gasto ni como ingreso
    kind: Literal["gasto", "ingreso", "traspaso"] = "gasto"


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


class MoveMerchantIn(BaseModel):
    clave: str = Field(min_length=4, max_length=200)
    category_id: int
    # Recordarlo para lo que llegue (regla). Con una búsqueda puntual puedes no querer.
    aprender: bool = True
    # Solo los que aún no tienen categoría (no toca lo que ya clasificaste).
    solo_pendientes: bool = False


class DataStartIn(BaseModel):
    desde: date | None = None  # None = guardar todo


class RestoreIn(BaseModel):
    account_id: str
    external_id: str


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
    anterior: float | None = None  # lo de esta categoría en el periodo anterior (para comparar)
    entradas: float = 0  # lo que entró en esta categoría (premios, devoluciones…)
    salidas: float = 0  # lo que salió


class Merchant(BaseModel):
    clave: str = ""  # para mover todo el comercio de categoría ("bizum:…" = persona, no se mueve)
    nombre: str
    total: float
    count: int
    category_id: int | None
    category_name: str
    emoji: str
    color: str


class DashboardOut(BaseModel):
    desde: date | None
    hasta: date | None
    total_gastos: float
    total_ingresos: float
    balance: float
    pendientes: int
    por_categoria: list[DashboardCategory]  # gastos (neto por categoría)
    por_categoria_ingresos: list[DashboardCategory] = []
    total_gastos_anterior: float | None = None
    comercios: list[Merchant] = []  # dónde más se va el dinero


class BudgetItem(BaseModel):
    category_id: int
    name: str
    emoji: str
    color: str
    modo: str  # "" | "eur" | "pct"
    valor: float
    limite: float | None  # en euros, ya resuelto
    gastado: float
    pct: float | None  # gastado / límite (1 = 100 %)
    prevision: float  # a fin de mes, al ritmo actual
    nivel: str | None  # ok | aviso | pasado
    media: float  # gasto medio de los 3 meses anteriores


class BudgetsOut(BaseModel):
    mes: str
    dia: int
    dias: int
    base: float  # ingresos mensuales de referencia para los %
    base_auto: float
    base_fija: float
    meses_base: list[str]
    total_limite: float
    total_gastado: float
    items: list[BudgetItem]


class BudgetIn(BaseModel):
    modo: Literal["", "eur", "pct"]
    valor: float = Field(0, ge=0, le=1_000_000)


class BudgetBaseIn(BaseModel):
    valor: float = Field(0, ge=0, le=10_000_000)  # 0 = automática


class PushKeys(BaseModel):
    p256dh: str = Field(min_length=20, max_length=200)
    auth: str = Field(min_length=8, max_length=100)


class PushSubIn(BaseModel):
    endpoint: str = Field(min_length=10, max_length=2000)
    keys: PushKeys


class PushOffIn(BaseModel):
    endpoint: str


class MonthFlow(BaseModel):
    mes: str
    entradas: float
    salidas: float
    neto: float
    count: int = 0


class MatrixRow(BaseModel):
    category_id: int | None
    name: str
    emoji: str
    color: str
    kind: str  # gasto | ingreso | pendiente
    entradas: float
    salidas: float
    neto: float
    media: float  # neto medio al mes
    valores: list[MonthFlow]


class MonthBalance(BaseModel):
    mes: str
    gastos: float
    ingresos: float
    balance: float


class MesDia(BaseModel):
    dia: int
    gasto: float  # lo que sube la curva ese día (una devolución puede dejarlo en negativo)
    ingreso: float
    movimientos: int


class MesCategoria(BaseModel):
    category_id: int
    nombre: str
    color: str
    emoji: str = ""
    total: float
    media: float  # en el mes en curso, la media hasta el mismo día
    diferencia: float


class MesOut(BaseModel):
    mes: str
    dias_mes: int
    hoy: int | None  # solo en el mes en curso
    dias: list[MesDia]
    acumulado: list[float]  # en el mes en curso, hasta hoy
    acumulado_anterior: list[float]
    acumulado_normal: list[float]  # vacío si no hay meses anteriores con gasto
    categorias: list[MesCategoria]
    meses_normal: int


class MatrixOut(BaseModel):
    meses: list[str]
    filas: list[MatrixRow]
    totales: list[MonthBalance]


class CategoryDetail(BaseModel):
    category: CategoryOut
    total: float  # neto en positivo según el tipo: lo gastado (gasto) o lo ingresado (ingreso)
    neto: float  # entradas − salidas, con signo
    entradas: float
    salidas: float
    count: int
    ticket_medio: float
    maximo: float
    anterior: float | None
    comercios: list[Merchant]
    meses: list[MonthFlow]
    presupuesto: BudgetItem | None = None


# ---------------------------------------------------------------------------
# Mi dinero (RF-027, API-015, API-016)
# ---------------------------------------------------------------------------
class CuentaDinero(BaseModel):
    id: str
    nombre: str
    alias: str = ""
    banco: str = ""
    moneda: str = "EUR"
    saldo: float | None  # en euros
    saldo_moneda: float | None  # en la moneda de la cuenta
    fuente: Literal["banco", "manual", "sin_saldo"]
    fecha: str | None  # hora del saldo del banco o día del saldo de referencia
    incluida: bool = True
    conectada: bool = False
    ultimo_movimiento: str | None = None
    saldo_referencia: float | None = None
    fecha_referencia: str | None = None


class HistoriaDia(BaseModel):
    dia: str
    total: float


class PrevisionDinero(BaseModel):
    fin_mes: float  # dinero a fin de mes si se gasta como un mes normal, sin nómina
    gasto_restante: float
    ingresos_esperados: float
    con_nomina: float
    dia_nomina: int | None = None
    nomina_recibida: bool = False


class DineroOut(BaseModel):
    total: float
    actualizado: str | None
    cuentas: list[CuentaDinero]
    historia: list[HistoriaDia]
    prevision: PrevisionDinero
    sin_cambio: int = 0


class CuentaPatch(BaseModel):
    alias: str | None = Field(default=None, max_length=40)
    incluida: bool | None = None
    saldo_referencia: float | None = Field(default=None, ge=-10_000_000, le=10_000_000)
    fecha_referencia: date | None = None


class AvisoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    kind: str
    title: str
    body: str
    url: str
    created_at: datetime
    read_at: datetime | None = None


class AvisosOut(BaseModel):
    no_leidos: int
    avisos: list[AvisoOut]


class LeidosIn(BaseModel):
    ids: list[int] | None = None  # vacío = todos


class AvisoPref(BaseModel):
    activo: bool | None = None
    umbral: float | None = None
