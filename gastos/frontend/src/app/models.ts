export interface Category {
  id: number;
  name: string;
  emoji: string;
  color: string;
  kind: 'gasto' | 'ingreso';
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
}

export interface Dashboard {
  desde: string | null;
  hasta: string | null;
  total_gastos: number;
  total_ingresos: number;
  balance: number;
  pendientes: number;
  por_categoria: DashboardCategory[];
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
