export interface Category {
  id: number;
  name: string;
  emoji: string;
  color: string;
  kind: 'gasto' | 'ingreso' | 'traspaso'; // traspaso: entre tus cuentas, no cuenta
  uso?: number; // nº de movimientos con esta categoría
  is_system?: boolean; // del sistema: no se puede borrar
  grupo?: string; // grupo del catálogo (Comida y salir, Moverse…) o «Tuyas»
}

export interface MonthTotal {
  mes: string; // "YYYY-MM"
  gastos: number;
  ingresos: number;
}

export interface Account {
  id: string;
  iban: string;
  name: string;
  institution_name: string;
  currency: string;
  balance: number;
  last_synced_at: string | null;
}

export interface Transaction {
  id: number;
  account_id: string;
  booking_date: string | null;
  amount: number;
  currency: string;
  description: string;
  counterparty: string;
  bank_status: string;
  status: 'pendiente' | 'auto' | 'manual';
  category_id: number | null;
  category: Category | null;
}

export interface DashboardCategory {
  category_id: number | null;
  category_name: string;
  emoji: string;
  color: string;
  total: number;
  count: number;
  anterior?: number | null; // lo de esta categoría en el periodo anterior equivalente
  entradas?: number; // lo que entró (premios, devoluciones…)
  salidas?: number; // lo que salió
}

/** Un comercio (o una persona, si es un Bizum) y lo que se ha ido allí, en neto. */
export interface Merchant {
  clave: string; // para mover todo el comercio de categoría ("bizum:…" = una persona: no se mueve)
  nombre: string;
  total: number;
  count: number;
  category_id: number | null;
  category_name: string;
  emoji: string;
  color: string;
}

export interface Dashboard {
  desde: string | null;
  hasta: string | null;
  total_gastos: number;
  total_ingresos: number;
  balance: number;
  pendientes: number;
  por_categoria: DashboardCategory[]; // gastos, neto por categoría
  por_categoria_ingresos: DashboardCategory[];
  total_gastos_anterior?: number | null;
  comercios?: Merchant[];
}

/** Límite mensual: sin límite, euros al mes o % de los ingresos del mes. */
export type BudgetMode = '' | 'eur' | 'pct';

export interface BudgetItem {
  category_id: number;
  name: string;
  emoji: string;
  color: string;
  modo: BudgetMode;
  valor: number;
  limite: number | null; // en euros, ya resuelto
  gastado: number;
  pct: number | null; // gastado / límite (1 = 100 %)
  prevision: number; // a fin de mes al ritmo actual
  nivel: 'ok' | 'aviso' | 'pasado' | null;
  media: number; // gasto medio de los 3 meses anteriores
}

export interface Budgets {
  mes: string;
  dia: number;
  dias: number;
  base: number; // ingresos mensuales sobre los que se calculan los %
  base_auto: number;
  base_fija: number;
  meses_base: string[];
  total_limite: number;
  total_gastado: number;
  items: BudgetItem[];
}

/** Lo que entra y sale de una categoría en un mes. */
export interface MonthFlow {
  mes: string;
  entradas: number;
  salidas: number;
  neto: number; // entradas − salidas
  count: number;
}

export interface MatrixRow {
  category_id: number | null; // null = pendiente
  name: string;
  emoji: string;
  color: string;
  kind: 'gasto' | 'ingreso' | 'pendiente';
  entradas: number;
  salidas: number;
  neto: number;
  media: number; // neto medio al mes
  valores: MonthFlow[];
}

export interface Matrix {
  meses: string[];
  filas: MatrixRow[];
  totales: { mes: string; gastos: number; ingresos: number; balance: number }[];
}

export interface CategoryDetail {
  category: Category;
  total: number; // en positivo: lo gastado (gasto) o lo ingresado (ingreso)
  neto: number; // entradas − salidas, con signo
  entradas: number;
  salidas: number;
  count: number;
  ticket_medio: number;
  maximo: number;
  anterior: number | null;
  comercios: Merchant[];
  meses: MonthFlow[]; // últimos 12 meses
  presupuesto: BudgetItem | null;
}

export interface Institution {
  id: string;
  name: string;
  logo: string;
}

export interface Consent {
  requisition_id: string;
  banco: string;
  status: string;
  caduca: string | null;
}

/** Cuántos movimientos más hay del mismo comercio (para ofrecer «cambiar todos»). */
export interface Similar {
  clave: string;
  comercio: string;
  otros: number;
  bizum: boolean; // Bizum a una persona: se clasifica uno a uno
  /** De esos otros, cuántos siguen sin clasificar. */
  pendientes?: number;
  /** Los más recientes, para que veas qué entraría. */
  ejemplos?: { texto: string; fecha: string | null; importe: number; categoria: string | null }[];
  /** El texto es demasiado general («compra», «pago»…) y lo clasificaría todo igual. */
  generica?: boolean;
}

// ---- Casa ----
export type DeviceKind = 'washer' | 'dishwasher' | 'tv' | 'player';
export type CommandStatus = 'enviando' | 'confirmada' | 'fallida' | 'no_confirmada';

export interface ProgramOption { id: string; label: string; values: (number | string)[]; default?: number | string; unit?: string; }
export interface Program { id: string; label: string; duration_min?: number; options: ProgramOption[]; }

export interface DeviceCapabilities {
  actions: string[];
  programs?: Program[];
  finish_at?: boolean;
  inputs?: string[];
  power_on_supported?: boolean;
  outputs?: { id: string; name: string }[];
  playlists?: { uri: string; name: string }[];
}

/** Estado normalizado (ver backend/app/casa/providers/base.py). */
export interface DeviceState {
  power?: boolean; phase?: 'apagado' | 'listo' | 'programado' | 'en_marcha' | 'pausado' | 'terminado' | 'error';
  program?: string | null; program_label?: string | null; remaining_min?: number | null;
  door_open?: boolean; remote_start_allowed?: boolean; finish_at?: string | null;
  volume?: number; muted?: boolean; input?: string; channel?: number;
  playing?: boolean; title?: string | null; artist?: string | null; output?: string;
}

export interface CasaCommand {
  id: number; device_id: number; device_name: string | null; action: string; params: Record<string, unknown>;
  source: string; status: CommandStatus; error_code: string | null;
  requested_at: string | null; confirmed_at: string | null; seconds_to_confirm: number | null;
}

export interface CasaDevice {
  id: number; provider: string; kind: DeviceKind; name: string; room: string; online: boolean;
  notify_finish: boolean; last_seen_at: string | null; state: DeviceState;
  capabilities?: DeviceCapabilities; last_command?: CasaCommand | null;
}

export interface CasaProvider {
  provider: string; label: string; auth: 'none' | 'token' | 'oauth'; help: string;
  status: 'ok' | 'caducada' | 'error' | null; expires_at: string | null; devices: number; last_error: string | null;
}

export interface CasaStatus { activa: boolean; motivo: string | null; proveedores: string[]; }

/** Mi dinero (RF-027): saldo de una cuenta según RN-011. */
export interface CuentaDinero {
  id: string;
  nombre: string;
  alias: string;
  banco: string;
  moneda: string;
  saldo: number | null; // en euros
  saldo_moneda: number | null; // en la moneda de la cuenta
  fuente: 'banco' | 'manual' | 'sin_saldo';
  fecha: string | null; // hora del saldo del banco o día del saldo de referencia
  incluida: boolean;
  conectada: boolean;
  ultimo_movimiento: string | null;
  saldo_referencia: number | null;
  fecha_referencia: string | null;
}

export interface Dinero {
  total: number;
  actualizado: string | null;
  cuentas: CuentaDinero[];
  historia: { dia: string; total: number }[];
  prevision: {
    fin_mes: number;
    gasto_restante: number;
    ingresos_esperados: number;
    con_nomina: number;
    dia_nomina: number | null;
    nomina_recibida: boolean;
  };
  sin_cambio: number;
}

export interface CuentaPatch {
  alias?: string;
  incluida?: boolean;
  saldo_referencia?: number | null;
  fecha_referencia?: string;
}

/** Un día del informe del mes: lo que sube la curva ese día (una devolución puede dejarlo en negativo). */
export interface MesDia {
  dia: number;
  gasto: number;
  ingreso: number;
  movimientos: number;
}

/** Informe visual del mes (API-017). */
export interface MesInforme {
  mes: string; // "YYYY-MM"
  dias_mes: number;
  hoy: number | null; // solo en el mes en curso
  dias: MesDia[];
  acumulado: number[]; // en el mes en curso, hasta hoy
  acumulado_anterior: number[];
  acumulado_normal: number[]; // vacío sin meses anteriores con gasto
  categorias: { category_id: number; nombre: string; color: string; emoji: string; total: number; media: number; diferencia: number }[];
  meses_normal: number;
}

/** Un aviso del centro de avisos (API-018). */
export interface Aviso {
  id: number;
  kind: 'presupuesto' | 'saldo_bajo' | 'gasto_grande' | 'nuevos' | 'resumen_semanal' | 'nomina' | 'permiso' | 'prueba';
  title: string;
  body: string;
  url: string;
  created_at: string;
  read_at: string | null;
}

export interface Avisos {
  no_leidos: number;
  avisos: Aviso[];
}

/** Preferencias de cada tipo de aviso (API-019). */
export type AvisoPrefs = Record<string, { activo: boolean; umbral?: number }>;
