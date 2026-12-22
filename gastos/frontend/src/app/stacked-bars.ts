import { Component, computed, input, output } from '@angular/core';
import { Matrix } from './models';
import { eur } from './eur.pipe';
import { isoDate, monthName } from './store.service';

interface Serie { key: string; name: string; color: string; vals: number[] }

/** Gasto de cada mes apilado por categoría (UI-006, guía `dataviz`): las 6 categorías que más
 *  gastan en el periodo y «Resto» en gris, con 2 px entre trozos, el total encima de cada barra y
 *  la media de los meses completos como regla discontinua. Cuadra con los totales del mes
 *  (RNF-012): cada categoría aporta su neto si es gasto y lo pendiente, lo que sale. Tocar una
 *  barra la selecciona y la leyenda lee ese mes. */
@Component({
  selector: 'app-stacked-bars',
  standalone: true,
  template: `
    <div class="chart" role="group" aria-label="Gasto de cada mes por categoría">
      @if (avgRatio() > 0) {
        <span class="avg" aria-hidden="true" [style.bottom]="'calc(22px + (100% - 42px) * ' + avgRatio().toFixed(4) + ')'">
          <span>Media {{ money(avg()) }}</span>
        </span>
      }
      @for (c of cols(); track c.mes) {
        <button type="button" class="col" [class.on]="c.mes === selected()" [class.dim]="!!selected() && c.mes !== selected()"
                [attr.aria-pressed]="c.mes === selected()" [attr.aria-label]="c.label" (click)="select.emit(c.mes)">
          <span class="tot">{{ c.total >= 0.5 ? compact(c.total) : '' }}</span>
          <span class="plot">
            <span class="stack" [style.height.%]="c.h">
              @for (s of c.segs; track s.key) { <span class="seg" [style.flex-grow]="s.v" [style.background]="s.color"></span> }
            </span>
          </span>
          <span class="x" [class.now]="c.mes === current">{{ c.short }}</span>
        </button>
      }
    </div>
    <ul class="legend" [attr.aria-label]="selected() ? 'Gasto de ' + long(selected()!) : 'Leyenda'">
      @if (selected(); as s) { <li class="when">{{ long(s) }} <b>{{ money(totalOf(s)) }}</b></li> }
      @for (l of legend(); track l.key) {
        <li><i [style.background]="l.color"></i>{{ l.name }}@if (l.value !== null) { <b>{{ money(l.value) }}</b> }</li>
      }
    </ul>
  `,
  styles: [`
    :host { display:block; }
    .chart { position:relative; display:grid; grid-auto-flow:column; grid-auto-columns:minmax(0, 1fr); gap:3px; height:200px; }
    .col { display:flex; flex-direction:column; align-items:center; gap:4px; border:0; background:none; padding:0; min-width:0;
           color:inherit; font:inherit; cursor:pointer; transition:opacity var(--dur-ui) var(--ease-out-ui); }
    .col.dim { opacity:.4; }
    .tot { height:16px; font-size:10.5px; font-weight:650; line-height:16px; font-variant-numeric:tabular-nums; white-space:nowrap; color:var(--muted); }
    .col.on .tot { color:var(--text); }
    .plot { flex:1; width:100%; display:flex; align-items:flex-end; justify-content:center; border-bottom:1px solid var(--line); margin-bottom:2px; }
    .stack { width:min(28px, 74%); display:flex; flex-direction:column-reverse; gap:2px; min-height:0; }
    .seg { flex-basis:0; min-height:0; border-radius:3px; }
    .x { height:16px; font-size:11px; line-height:16px; color:var(--faint); }
    .x.now { color:var(--text); }
    .avg { position:absolute; left:0; right:0; border-top:1px dashed var(--muted); pointer-events:none; opacity:.8; }
    .avg span { position:absolute; right:0; bottom:2px; font-size:10px; color:var(--muted); background:var(--surface); padding-left:4px; }
    .legend { list-style:none; margin:14px 0 0; padding:0; display:flex; flex-wrap:wrap; gap:6px 14px; font-size:12.5px; color:var(--muted); }
    .legend li { display:flex; align-items:center; gap:6px; }
    .legend i { width:10px; height:10px; border-radius:3px; }
    .legend b { color:var(--text); font-weight:650; font-variant-numeric:tabular-nums; }
    .legend .when { width:100%; color:var(--text); font-weight:600; text-transform:capitalize; }
  `],
})
export class StackedBarsComponent {
  data = input<Matrix | null>(null);
  selected = input<string | null>(null);
  select = output<string>();
  current = isoDate(new Date()).slice(0, 7);

  /** Las 6 categorías con más gasto en el periodo y «Resto». */
  private series = computed<Serie[]>(() => {
    const m = this.data();
    if (!m) return [];
    const rows: Serie[] = m.filas
      .map((r) => ({ key: String(r.category_id ?? 'pend'), name: r.name, color: r.color,
                     vals: r.valores.map((v) => (r.category_id === null ? v.salidas : Math.max(0, -v.neto))) }))
      .filter((r) => r.vals.some((v) => v > 0));
    const total = (s: Serie) => s.vals.reduce((a, b) => a + b, 0);
    rows.sort((a, b) => total(b) - total(a));
    const out = rows.slice(0, 6);
    const rest = rows.slice(6);
    if (rest.length) {
      out.push({ key: 'resto', name: 'Resto', color: 'var(--faint)', vals: m.meses.map((_, i) => rest.reduce((s, r) => s + r.vals[i], 0)) });
    }
    return out;
  });

  /** Media de los meses completos con gasto (sin el mes en curso). */
  avg = computed(() => {
    const t = (this.data()?.totales ?? []).filter((x) => x.mes !== this.current && x.gastos > 0);
    return t.length ? t.reduce((s, x) => s + x.gastos, 0) / t.length : 0;
  });
  private max = computed(() => Math.max(1, this.avg(), ...(this.data()?.totales ?? []).map((t) => t.gastos)));
  avgRatio = computed(() => this.avg() / this.max());

  cols = computed(() => {
    const m = this.data();
    if (!m) return [];
    const series = this.series();
    return m.meses.map((mes, i) => {
      const total = m.totales[i]?.gastos ?? 0;
      const segs = series.map((s) => ({ key: s.key, v: s.vals[i], color: s.color })).filter((s) => s.v > 0);
      const parts = segs.length ? ': ' + series.filter((s) => s.vals[i] > 0).map((s) => `${s.name} ${this.money(s.vals[i])}`).join(', ') : '';
      return { mes, total, segs, h: (total / this.max()) * 100, short: monthName(mes, false),
               label: `${this.long(mes)}, ${this.money(total)} gastados${parts}` };
    });
  });

  legend = computed(() => {
    const m = this.data();
    const i = m && this.selected() ? m.meses.indexOf(this.selected()!) : -1;
    return this.series().map((s) => ({ key: s.key, name: s.name, color: s.color, value: i >= 0 ? s.vals[i] : null }));
  });

  totalOf(mes: string) {
    const m = this.data();
    return m?.totales[m.meses.indexOf(mes)]?.gastos ?? 0;
  }
  money(v: number) { return eur(v, 'int'); }
  /** Cabe encima de una barra estrecha: «845», «1,2k». */
  compact(v: number) { return v >= 1000 ? (v / 1000).toFixed(1).replace('.', ',') + 'k' : String(Math.round(v)); }
  long(mes: string) { return `${monthName(mes)} ${mes.slice(0, 4)}`; }
}
