import { Component, computed, input, output, signal } from '@angular/core';
import { MonthTotal } from './models';
import { isoDate } from './store.service';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_LONG = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function monthName(mes: string, long = true): string {
  const m = Number(mes.slice(5, 7)) - 1;
  return (long ? MONTHS_LONG : MONTHS)[m] ?? mes;
}

/** Gasto por mes (una sola serie → sin leyenda). Tocar una barra selecciona ese mes. */
@Component({
  selector: 'app-month-chart',
  standalone: true,
  template: `
    <div class="chart" role="group" aria-label="Gasto por mes">
      @for (m of data(); track m.mes) {
        <button class="col" [class.on]="m.mes === shown()" [attr.aria-pressed]="m.mes === selected()"
                [attr.aria-label]="long(m.mes) + ': ' + money(m.gastos) + ' gastados'"
                (click)="selectMonth.emit(m.mes)" (mouseenter)="hover.set(m.mes)" (mouseleave)="hover.set(null)">
          <span class="plot">
            <span class="val num" [class.hidden]="m.mes !== shown()">{{ money(m.gastos) }}</span>
            <span class="bar" [style.height]="'calc((100% - 22px) * ' + ratio(m.gastos) + ')'"></span>
          </span>
          <span class="x" [class.now]="m.mes === current">{{ short(m.mes) }}</span>
        </button>
      }
    </div>
  `,
  styles: [`
    .chart { display:grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:2px; padding:4px 4px 0; }
    .col { display:flex; flex-direction:column; align-items:center; gap:6px; border:none; background:none; padding:0;
           min-width:0; border-radius:10px; }
    .col:focus-visible { outline-offset:2px; }
    .plot { position:relative; width:100%; height:132px; display:flex; flex-direction:column; justify-content:flex-end;
            align-items:center; border-bottom:1px solid var(--border); }
    .val { font-size:12px; font-weight:700; color:var(--text); white-space:nowrap; margin-bottom:4px; line-height:18px; }
    .val.hidden { visibility:hidden; }
    /* Marca fina: máx. 24px, extremo redondeado arriba y recto en la base */
    .bar { width:min(24px, 70%); min-height:0; border-radius:4px 4px 0 0;
           background:color-mix(in srgb, var(--accent) 38%, var(--surface)); transition:height .45s var(--ease), background .2s; }
    .col.on .bar { background:var(--accent); }
    .x { font-size:12px; color:var(--muted); text-transform:capitalize; }
    .x.now { color:var(--text); font-weight:700; }
  `],
})
export class MonthChartComponent {
  data = input<MonthTotal[]>([]);
  selected = input<string | null>(null);
  selectMonth = output<string>();
  hover = signal<string | null>(null);
  current = isoDate(new Date()).slice(0, 7); // fecha local (no UTC)

  private max = computed(() => Math.max(1, ...this.data().map((m) => m.gastos)));
  /** Mes cuyo valor se rotula: el señalado, si no el seleccionado, si no el último. */
  shown = computed(() => this.hover() ?? this.selected() ?? this.data().at(-1)?.mes ?? null);

  private fmt = new Intl.NumberFormat('es-ES', {
    style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' as unknown as boolean,
  });
  money(v: number) { return this.fmt.format(v); }
  ratio(v: number) { return (v / this.max()).toFixed(4); }
  short(mes: string) { return monthName(mes, false); }
  long(mes: string) { return `${monthName(mes)} ${mes.slice(0, 4)}`; }
}
