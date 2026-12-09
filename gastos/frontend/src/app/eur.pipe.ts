import { Pipe, PipeTransform } from '@angular/core';

/** '' = "−12,30 €" · 'sign' = también "+" en positivos · 'int' = sin céntimos · 'sign-int' = ambos. */
export type EurMode = '' | 'sign' | 'int' | 'sign-int';

// useGrouping 'always': "5.550,00 €" (por defecto es-ES no separa los miles con 4 cifras).
const opts = { style: 'currency', currency: 'EUR', useGrouping: 'always' as unknown as boolean } as const;
const FMT = new Intl.NumberFormat('es-ES', opts);
const FMT_INT = new Intl.NumberFormat('es-ES', { ...opts, maximumFractionDigits: 0, minimumFractionDigits: 0 });

/** Formato es-ES con el signo menos tipográfico (−, U+2212), como en un extracto impreso. */
export function eur(value: number | null | undefined, mode: EurMode = ''): string {
  const v = value ?? 0;
  const s = (mode.endsWith('int') ? FMT_INT : FMT).format(Math.abs(v));
  if (v < 0 && Math.abs(v) >= 0.005) return '−' + s;
  return mode.startsWith('sign') && v > 0 ? '+' + s : s;
}

@Pipe({ name: 'eur', standalone: true })
export class EurPipe implements PipeTransform {
  transform(value: number | null | undefined, mode: EurMode = ''): string {
    return eur(value, mode);
  }
}
