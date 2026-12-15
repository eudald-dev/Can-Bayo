import { Component, computed, input, output, signal } from '@angular/core';
import { MonthFlow } from './models';
import { eur } from './eur.pipe';
import { isoDate, monthName } from './store.service';

/** Entradas y salidas por mes sobre una línea cero (un solo eje, en euros):
 *  lo que entra sube, lo que sale cuelga, y si un mes tiene de las dos (p. ej. juego:
 *  apostado y cobrado) una raya marca el neto. Una sola serie por gráfico: sin leyenda.
 *  - `mini`: fila de «Mes a mes» (sin ejes ni interacción; la fila entera es el enlace).
 *  - normal: lectura exacta del mes señalado (o tocado), que hace de tooltip accesible. */
@Component({
  selector: 'app-flow-chart',
  standalone: true,
  host: { '[class.mini]': 'mini()' },
  template: `
    @if (!mini()) {
      <p class="read" aria-live="polite">
        @if (shownFlow(); as m) {
          <b class="cap">{{ long(m.mes) }}</b>
          @if (m.entradas) { <span>{{ inLabel() }} <b class="num">{{ money(m.entradas) }}</b></span> }
          @if (m.salidas) { <span>{{ outLabel() }} <b class="num">{{ money(m.salidas) }}</b></span> }
          @if (mixed(m) || netAlways()) { <span>{{ netLabel() }} <b class="num">{{ money(m.neto, true) }}</b></span> }
          @if (!m.entradas && !m.salidas) { <span class="muted">Sin movimientos</span> }
        }
      </p>
    }
    <div class="plot" [style.--c]="color()" [attr.role]="mini() ? 'img' : 'group'" [attr.aria-label]="summary()">
      <span class="zero" [style.top.%]="(onlyOut() ? 1 : g().base) * 100"></span>
      @for (m of data(); track m.mes) {
        <button type="button" class="col" [class.on]="!mini() && m.mes === focused()" [disabled]="mini()"
                [attr.aria-hidden]="mini() ? true : null" [attr.aria-label]="mini() ? null : aria(m)"
                [attr.aria-pressed]="mini() ? null : m.mes === selected()"
                (click)="pick(m.mes)" (pointerenter)="hover.set(m.mes)" (pointerleave)="hover.set(null)">
          @if (onlyOut()) {
            <!-- Solo gasto: las barras suben, que se lee mejor que colgando -->
            @if (m.salidas) { <span class="up" [style.bottom.%]="0" [style.height.%]="m.salidas / g().span * 100"></span> }
          } @else {
            @if (m.entradas) { <span class="up" [style.bottom.%]="(1 - g().base) * 100" [style.height.%]="m.entradas / g().span * 100"></span> }
            @if (m.salidas) { <span class="down" [style.top.%]="g().base * 100" [style.height.%]="m.salidas / g().span * 100"></span> }
          }
          @if (mixed(m)) { <span class="net" [style.top.%]="(g().base - m.neto / g().span) * 100"></span> }
        </button>
      }
    </div>
    @if (!mini()) {
      <div class="xs" aria-hidden="true">
        @for (m of data(); track m.mes) { <span class="hud" [class.now]="m.mes === current">{{ short(m.mes) }}</span> }
      </div>
    }
  `,
  styles: [`
    :host { display:grid; gap:8px; }
    .read { display:flex; flex-wrap:wrap; gap:2px 14px; margin:0; min-height:22px; font-size:var(--fs-sub); color:var(--muted); }
    .read b { color:var(--text); font-weight:600; }
    .cap { text-transform:capitalize; }
    .plot { position:relative; display:grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:3px; height:150px; }
    :host(.mini) .plot { height:34px; gap:2px; }
    .zero { position:absolute; left:0; right:0; height:1px; margin-top:-.5px; background:var(--line); z-index:1; }
    .col { position:relative; height:100%; min-width:0; padding:0; border:0; background:none; color:inherit; }
    .col:disabled { cursor:inherit; }
    .up, .down { position:absolute; left:18%; right:18%; background:var(--c); }
    :host(.mini) .up, :host(.mini) .down { left:8%; right:8%; }
    .up { border-radius:4px 4px 0 0; transform-origin:bottom; }
    .down { border-radius:0 0 4px 4px; transform-origin:top; }
    .up, .down { transition:transform var(--dur-reveal) var(--ease-out), opacity var(--dur-ui); }
    @starting-style { .up, .down { transform:scaleY(0); } }
    .net { position:absolute; left:4%; right:4%; height:2px; margin-top:-1px; background:var(--text); border-radius:1px; z-index:2; }
    .col:not(.on) .up, .col:not(.on) .down { opacity:.78; }
    :host(:not(.mini)) .plot:has(.on) .col:not(.on) .up, :host(:not(.mini)) .plot:has(.on) .col:not(.on) .down { opacity:.45; }
    .xs { display:grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:3px; text-align:center; }
    .xs .hud { font-size:10px; }
    .xs .now { color:var(--text); }
  `],
})
export class FlowChartComponent {
  data = input<MonthFlow[]>([]);
  color = input('var(--accent)');
  mini = input(false, { transform: (v: boolean | string) => v !== false });
  selected = input<string | null>(null);
  /** Cómo se llama cada cosa: «Entra/Sale/Neto» o «Ingresos/Gastos/Balance». */
  inLabel = input('Entra');
  outLabel = input('Sale');
  netLabel = input('Neto');
  /** Enseña el neto aunque el mes solo tenga entradas o salidas (p. ej. el balance). */
  netAlways = input(false);
  selectMonth = output<string>();

  hover = signal<string | null>(null);
  current = isoDate(new Date()).slice(0, 7);

  /** base = dónde cae la línea cero (0 arriba, 1 abajo); span = euros que caben en el alto. */
  g = computed(() => {
    const d = this.data();
    const maxIn = Math.max(0, ...d.map((m) => m.entradas));
    const maxOut = Math.max(0, ...d.map((m) => m.salidas));
    const span = Math.max(maxIn + maxOut, 0.01);
    return { base: maxIn / span, span };
  });
  /** Categoría que solo gasta (nada entra en todo el periodo). */
  onlyOut = computed(() => this.data().every((m) => !m.entradas) && this.data().some((m) => m.salidas));
  /** El mes resaltado: solo si lo señalas o lo eliges (si no, todos igual). */
  focused = computed(() => this.hover() ?? this.selected());
  /** El mes que se lee arriba: el resaltado o, si no hay, el último. */
  shown = computed(() => this.focused() ?? this.data().at(-1)?.mes ?? null);
  shownFlow = computed(() => this.data().find((m) => m.mes === this.shown()) ?? null);
  summary = computed(() => {
    const d = this.data();
    const e = d.reduce((s, m) => s + m.entradas, 0), o = d.reduce((s, m) => s + m.salidas, 0);
    return `${d.length} meses: entra ${eur(e, 'int')}, sale ${eur(o, 'int')}, neto ${eur(e - o, 'sign-int')}`;
  });

  /** Entra y sale dinero de verdad ese mes (unos céntimos devueltos no cuentan): se marca el neto. */
  mixed(m: MonthFlow) {
    return m.entradas > 0 && m.salidas > 0 && Math.min(m.entradas, m.salidas) >= 0.1 * Math.max(m.entradas, m.salidas);
  }

  pick(mes: string) {
    if (!this.mini()) this.selectMonth.emit(mes);
  }
  aria(m: MonthFlow) {
    return `${this.long(m.mes)}: ${this.inLabel().toLowerCase()} ${eur(m.entradas)}, ${this.outLabel().toLowerCase()} ${eur(m.salidas)}, ${this.netLabel().toLowerCase()} ${eur(m.neto, 'sign')}`;
  }
  money(v: number, sign = false) { return eur(v, sign ? 'sign-int' : 'int'); }
  short(mes: string) { return monthName(mes, false); }
  long(mes: string) { return `${monthName(mes)} ${mes.slice(0, 4)}`; }
}
