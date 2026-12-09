import { Component, computed, input, output, signal } from '@angular/core';
import { MonthTotal } from './models';
import { eur } from './eur.pipe';
import { isoDate, monthName } from './store.service';

/** Gasto por mes (una sola serie → sin leyenda) con la media como regla discontinua.
 *  Tocar una barra filtra el Resumen por ese mes. */
@Component({
  selector: 'app-month-chart',
  standalone: true,
  template: `
    <div class="chart" role="group" aria-label="Gasto por mes">
      @if (avgRatio() > 0) {
        <span class="avg" aria-hidden="true" [style.bottom]="'calc(25px + (100% - 47px) * ' + avgRatio() + ')'">
          <span class="hud">Media {{ money(avg()) }}</span>
        </span>
      }
      @for (m of data(); track m.mes) {
        <button class="col" [class.on]="m.mes === shown()" [attr.aria-pressed]="m.mes === selected()"
                [attr.aria-label]="long(m.mes) + ': ' + money(m.gastos) + ' gastados'"
                (click)="selectMonth.emit(m.mes)" (pointerenter)="hover.set(m.mes)" (pointerleave)="hover.set(null)">
          <span class="plot">
            <span class="val" [class.hidden]="m.mes !== shown()">{{ money(m.gastos) }}</span>
            <span class="bar" [style.transform]="'scaleY(' + ratio(m.gastos) + ')'"></span>
          </span>
          <span class="x hud" [class.now]="m.mes === current">{{ short(m.mes) }}</span>
        </button>
      }
    </div>
  `,
  styles: [`
    .chart { position:relative; display:grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:4px; height:172px; }
    .col { display:flex; flex-direction:column; align-items:center; gap:8px; border:0; background:none; padding:0; min-width:0; color:inherit; }
    .plot { position:relative; flex:1; width:100%; display:flex; flex-direction:column; justify-content:flex-end; align-items:center;
            border-bottom:1px solid var(--line); }
    .val { position:absolute; top:0; font:600 12px/18px var(--font-display); font-stretch:112%; font-variant-numeric:tabular-nums;
           white-space:nowrap; transition:opacity var(--dur-ui) var(--ease-out-ui); }
    .val.hidden { opacity:0; }
    /* La barra crece con transform (sin relayout); su altura útil deja sitio a la etiqueta */
    .bar { width:min(26px, 62%); height:calc(100% - 22px); transform-origin:bottom; background:color-mix(in srgb, var(--text) 18%, transparent);
           transition:transform var(--dur-base) var(--ease-out), background-color var(--dur-ui) var(--ease-out-ui); }
    .col.on .bar { background:var(--accent); }
    .x { line-height:16px; }
    .x.now { color:var(--text); }
    .avg { position:absolute; left:0; right:0; z-index:1; border-top:1px dashed var(--muted); pointer-events:none; opacity:.8; }
    .avg .hud { position:absolute; right:0; bottom:2px; font-size:10px; background:var(--surface); padding-left:4px; }
  `],
})
export class MonthChartComponent {
  data = input<MonthTotal[]>([]);
  selected = input<string | null>(null);
  avg = input(0);
  selectMonth = output<string>();
  hover = signal<string | null>(null);
  current = isoDate(new Date()).slice(0, 7); // fecha local (no UTC)

  private max = computed(() => Math.max(1, this.avg(), ...this.data().map((m) => m.gastos)));
  avgRatio = computed(() => this.avg() / this.max());
  /** Mes cuyo valor se rotula: el señalado, si no el seleccionado, si no el último. */
  shown = computed(() => this.hover() ?? this.selected() ?? this.data().at(-1)?.mes ?? null);

  money(v: number) { return eur(v, 'int'); }
  ratio(v: number) { return (v / this.max()).toFixed(4); }
  short(mes: string) { return monthName(mes, false); }
  long(mes: string) { return `${monthName(mes)} ${mes.slice(0, 4)}`; }
}
