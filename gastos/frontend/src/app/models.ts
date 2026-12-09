export interface Category {
  id: number;
  name: string;
  emoji: string;
  color: string;
  kind: 'gasto' | 'ingreso' | 'traspaso'; // traspaso: entre tus cuentas, no cuenta
  uso?: number; // nº de movimientos con esta categoría
  is_system?: boolean; // del sistema: no se puede borrar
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
}
