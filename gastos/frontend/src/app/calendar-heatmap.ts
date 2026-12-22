import { Component, computed, input, output } from '@angular/core';
import { MesDia } from './models';
import { eur } from './eur.pipe';

const WD = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const WD_LONG = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

/** Calendario del mes (UI-003, guía `dataviz`): una celda por día con lo gastado y un solo color
 *  cuya intensidad sube con el gasto. Cuatro niveles por cuartiles de los días con gasto, para que
 *  un día de alquiler no apague todos los demás. Un día con más devoluciones que gasto se lee en
 *  verde con «+». Tocar un día lo abre (hoja con sus movimientos). */
@Component({
  selector: 'app-calendar-heatmap',
  standalone: true,
  template: `
    <div class="wd" aria-hidden="true">@for (d of wd; track $index) { <span>{{ d }}</span> }</div>
    <div class="grid" role="group" [attr.aria-label]="aria()">
      @for (c of cells(); track c.key) {
        @if (c.dia) {
          <button type="button" [class]="'day lv' + c.level" [class.future]="c.future" [class.today]="c.today"
                  [class.on]="c.dia === selected()" [disabled]="c.future" [attr.aria-label]="c.label" (click)="pick.emit(c.dia)">
            <span class="n">{{ c.dia }}</span>
            <span class="v" [class.pos]="c.gasto < 0">{{ c.text }}</span>
          </button>
        } @else { <span></span> }
      }
    </div>
    <div class="legend" aria-hidden="true">
      <span>Menos</span>@for (l of levels; track l) { <i [class]="'lv' + l"></i> }<span>Más gasto · importes en €</span>
    </div>
  `,
  styles: [`
    :host { display:block; }
    .wd, .grid { display:grid; grid-template-columns:repeat(7, minmax(0, 1fr)); gap:4px; }
    .wd span { text-align:center; font-size:11px; font-weight:600; color:var(--faint); padding-bottom:4px; }
    .day { aspect-ratio:1; min-height:40px; border:0; border-radius:10px; padding:5px 0; display:flex; flex-direction:column;
           align-items:center; justify-content:space-between; font:inherit; color:var(--text); background:var(--surface-2); cursor:pointer;
           transition:transform var(--dur-ui) var(--ease-out-ui); }
    .day:active { transform:scale(.94); }
    .n { font-size:11px; line-height:1; color:var(--muted); }
    .v { font-size:12px; line-height:1; font-weight:650; font-variant-numeric:tabular-nums; min-height:12px; }
    .lv1 { background:color-mix(in srgb, var(--accent) 16%, var(--surface-2)); }
    .lv2 { background:color-mix(in srgb, var(--accent) 32%, var(--surface-2)); }
    .lv3 { background:color-mix(in srgb, var(--accent) 52%, var(--surface-2)); }
    .lv4 { background:var(--accent); color:var(--on-accent); }
    .lv3 .n, .lv4 .n { color:inherit; opacity:.75; }
    .today { box-shadow:inset 0 0 0 2px var(--text); }
    .on { outline:2px solid var(--accent); outline-offset:2px; }
    .future { background:none; color:var(--faint); cursor:default; }
    .future .n { color:var(--faint); }
    .pos { color:var(--pos); }
    .legend { display:flex; align-items:center; justify-content:flex-end; gap:4px; margin-top:10px; font-size:11px; color:var(--faint); }
    .legend i { width:12px; height:12px; border-radius:3px; }
  `],
})
export class CalendarHeatmapComponent {
  mes = input.required<string>();
  dias = input<MesDia[]>([]);
  hoy = input<number | null>(null);
  selected = input<number | null>(null);
  pick = output<number>();
  wd = WD;
  levels = [1, 2, 3, 4];

  /** Cuartiles de los días con gasto (los límites entre niveles). */
  private cuts = computed(() => {
    const v = this.dias().map((d) => d.gasto).filter((g) => g >= 0.5).sort((a, b) => a - b);
    const q = (p: number) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
    return v.length ? [q(0.25), q(0.5), q(0.75)] : [Infinity, Infinity, Infinity];
  });

  cells = computed(() => {
    const [y, m] = this.mes().split('-').map(Number);
    const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7; // la semana empieza en lunes
    const [c1, c2, c3] = this.cuts();
    const hoy = this.hoy();
    const out: { key: string; dia: number; gasto: number; level: number; text: string; label: string; future: boolean; today: boolean }[] = [];
    for (let i = 0; i < offset; i++) out.push({ key: 'p' + i, dia: 0, gasto: 0, level: 0, text: '', label: '', future: false, today: false });
    for (const d of this.dias()) {
      const g = d.gasto;
      const future = hoy !== null && d.dia > hoy;
      const level = future || g < 0.5 ? 0 : g < c1 ? 1 : g < c2 ? 2 : g < c3 ? 3 : 4;
      const wd = WD_LONG[(offset + d.dia - 1) % 7];
      const what = g >= 0.005 ? `${eur(g)} gastados` : g <= -0.005 ? `te devolvieron ${eur(-g)}` : 'sin gasto';
      out.push({
        key: 'd' + d.dia, dia: d.dia, gasto: g, level, future, today: d.dia === hoy,
        text: future ? '' : this.short(g),
        label: `${wd} ${d.dia}: ${what}${d.movimientos ? `, ${d.movimientos} movimiento${d.movimientos === 1 ? '' : 's'}` : ''}`,
      });
    }
    return out;
  });

  aria = computed(() => `Gasto de cada día de ${this.mes()}. Toca un día para ver sus movimientos.`);

  /** Cabe en una celda de 40 px: «45», «1,2k», «+10» (los euros van en la leyenda). */
  private short(g: number): string {
    const a = Math.abs(g);
    if (a < 0.5) return '';
    const s = a >= 1000 ? (a / 1000).toFixed(1).replace('.', ',') + 'k' : String(Math.round(a));
    return g < 0 ? '+' + s : s;
  }
}
