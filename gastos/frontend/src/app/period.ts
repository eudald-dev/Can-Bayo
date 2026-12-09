import { isoDate, monthName } from './store.service';

/** Periodos del Resumen y del detalle de categoría. 'sel' = un mes elegido en el gráfico. */
export type Period = 'mes' | 'anterior' | '3m' | 'año' | 'todo' | 'sel';

export const PERIODS: { id: Exclude<Period, 'sel'>; label: string }[] = [
  { id: 'mes', label: 'Este mes' },
  { id: 'anterior', label: 'Mes pasado' },
  { id: '3m', label: '3 meses' },
  { id: 'año', label: 'Este año' },
  { id: 'todo', label: 'Todo' },
];

export function isPeriod(v: unknown): v is Period {
  return v === 'sel' || PERIODS.some((p) => p.id === v);
}

/** [desde, hasta] en ISO (fecha local); vacío = todo. */
export function periodRange(p: Period, sel: string | null, now = new Date()): [string?, string?] {
  const y = now.getFullYear(), m = now.getMonth();
  switch (p) {
    case 'mes': return [isoDate(new Date(y, m, 1)), isoDate(now)];
    case 'anterior': return [isoDate(new Date(y, m - 1, 1)), isoDate(new Date(y, m, 0))];
    case '3m': return [isoDate(new Date(y, m - 2, 1)), isoDate(now)];
    case 'año': return [isoDate(new Date(y, 0, 1)), isoDate(now)];
    case 'sel': {
      if (!sel) return [];
      const [yy, mm] = sel.split('-').map(Number);
      return [isoDate(new Date(yy, mm - 1, 1)), isoDate(new Date(yy, mm, 0))];
    }
    default: return [];
  }
}

export function periodLabel(p: Period, sel: string | null, now = new Date()): string {
  switch (p) {
    case 'sel': return sel ? monthName(sel) : '';
    case 'mes': return monthName(isoDate(now));
    case 'anterior': return monthName(isoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
    default: return PERIODS.find((x) => x.id === p)?.label.toLowerCase() ?? '';
  }
}

/** Con qué se compara cada periodo, para «+34 € vs …» (lo calcula el backend:
 *  stats.previous_window; «este mes» se compara con el mes pasado hasta el mismo día). */
export function prevLabel(p: Period): string {
  switch (p) {
    case 'mes': return 'mes pasado';
    case 'anterior': case 'sel': return 'mes anterior';
    case '3m': return '3 meses antes';
    case 'año': return 'año pasado';
    default: return '';
  }
}
