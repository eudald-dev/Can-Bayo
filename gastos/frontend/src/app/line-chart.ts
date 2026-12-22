import { Component, computed, input, signal } from '@angular/core';
import { eur } from './eur.pipe';

export interface LineSeries {
  name: string;
  values: (number | null)[];
  color: string;
  width?: number; // 2 por defecto
  dashed?: boolean; // proyección
}

/** Líneas en SVG propio (guía `dataviz`): un solo eje en euros, rejilla fina, 2 px, proyección
 *  discontinua, lectura exacta al tocar o pasar (equivale al tooltip) y, con `extremes`, el mínimo
 *  y el máximo de la primera serie rotulados. Con dos series o más, la lectura hace de leyenda.
 *  El trazo no se deforma al estirar el SVG (`vector-effect: non-scaling-stroke`). */
@Component({
  selector: 'app-line-chart',
  standalone: true,
  template: `
    <div class="read" aria-live="polite">
      <span class="when">{{ readLabel() }}</span>
      @for (r of readout(); track r.name) {
        <span class="it"><i [style.color]="r.color" [class.dash]="r.dashed"></i>{{ r.name }} <b>{{ money(r.value) }}</b></span>
      }
    </div>
    <div class="plot" [style.height.px]="height()" role="img" [attr.aria-label]="aria()"
         (pointermove)="move($event)" (pointerdown)="move($event)" (pointerleave)="hover.set(null)">
      @for (g of grid(); track g.v) {
        <span class="grid" [class.zero]="g.v === 0" [style.top.%]="g.y"><span class="gl">{{ money(g.v) }}</span></span>
      }
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
        @for (p of paths(); track p.name) {
          <path [attr.d]="p.d" fill="none" [attr.stroke]="p.color" [attr.stroke-width]="p.width"
                vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"
                [attr.stroke-dasharray]="p.dashed ? '5 5' : null" />
        }
      </svg>
      @if (marker() !== null) { <span class="mark" [style.left.%]="x(marker()!)"></span> }
      @for (e of extremes() ? ext() : []; track e.kind) {
        <span class="ext" [class.low]="e.kind === 'min'" [style.left.%]="e.x" [style.top.%]="e.y">{{ money(e.v) }}</span>
      }
      @if (hover() !== null) {
        <span class="cross" [style.left.%]="x(hover()!)"></span>
        @for (d of dots(); track d.name) {
          <span class="dot" [style.left.%]="d.x" [style.top.%]="d.y" [style.background]="d.color"></span>
        }
      }
    </div>
    @if (ticks().length) {
      <div class="xs" aria-hidden="true">
        @for (t of ticks(); track t.i) {
          <span [style.left.%]="x(t.i)" [class.l]="x(t.i) < 8" [class.r]="x(t.i) > 92">{{ t.label }}</span>
        }
      </div>
    }
  `,
  styles: [`
    :host { display:block; }
    .read { display:flex; flex-wrap:wrap; align-items:baseline; gap:2px 12px; min-height:20px; margin-bottom:10px; font-size:13px; color:var(--muted); }
    .read .when { color:var(--text); font-weight:600; }
    .read b { color:var(--text); font-weight:650; font-variant-numeric:tabular-nums; }
    .read i { display:inline-block; width:12px; height:3px; border-radius:2px; margin-right:5px; vertical-align:middle; background:currentColor; }
    .read i.dash { height:0; background:none; border-top:2px dashed currentColor; border-radius:0; }
    .plot { position:relative; touch-action:pan-y; cursor:crosshair; }
    svg { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
    .grid { position:absolute; left:0; right:0; border-top:1px solid var(--line); }
    .grid.zero { border-top-color:var(--faint); }
    .gl { position:absolute; right:0; bottom:1px; font-size:11px; color:var(--faint); background:var(--surface); padding-left:4px; font-variant-numeric:tabular-nums; }
    .mark, .cross { position:absolute; top:0; bottom:0; width:1px; background:var(--text); opacity:.18; pointer-events:none; }
    .cross { opacity:.45; }
    .dot { position:absolute; width:9px; height:9px; margin:-4.5px 0 0 -4.5px; border-radius:50%; box-shadow:0 0 0 2px var(--surface); pointer-events:none; }
    .ext { position:absolute; transform:translate(-50%, -135%); font-size:11px; font-weight:650; color:var(--muted); white-space:nowrap; pointer-events:none; }
    .ext.low { transform:translate(-50%, 35%); }
    .xs { position:relative; height:16px; margin-top:6px; font-size:11px; color:var(--faint); }
    .xs span { position:absolute; transform:translateX(-50%); white-space:nowrap; }
    .xs span.l { transform:none; } .xs span.r { transform:translateX(-100%); }
  `],
})
export class LineChartComponent {
  series = input<LineSeries[]>([]);
  /** Etiqueta de cada punto para la lectura («22 dic»). */
  labels = input<string[]>([]);
  ticks = input<{ i: number; label: string }[]>([]);
  height = input(170);
  /** Punto marcado con una línea vertical (p. ej. hoy). */
  marker = input<number | null>(null);
  /** Punto que se lee cuando no se toca nada (por defecto, el último con datos). */
  readAt = input<number | null>(null);
  extremes = input(false);
  aria = input('Gráfico de líneas');
  /** Sin céntimos por defecto. */
  cents = input(false);

  hover = signal<number | null>(null);

  private n = computed(() => Math.max(0, ...this.series().map((s) => s.values.length)));
  private domain = computed(() => {
    const vals = this.series().flatMap((s) => s.values.filter((v): v is number => v !== null));
    if (!vals.length) return { lo: 0, hi: 1 };
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (hi - lo < 1) { hi += 1; lo -= 1; }
    const pad = (hi - lo) * 0.1;
    return { lo: lo - pad, hi: hi + pad };
  });

  x(i: number) { const n = this.n(); return n > 1 ? (i / (n - 1)) * 100 : 50; }
  private y(v: number) { const { lo, hi } = this.domain(); return 100 - ((v - lo) / (hi - lo)) * 100; }

  paths = computed(() => this.series().map((s) => {
    let d = '', pen = false;
    s.values.forEach((v, i) => {
      if (v === null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${((this.x(i) * 10)).toFixed(1)} ${this.y(v).toFixed(2)}`;
      pen = true;
    });
    return { name: s.name, color: s.color, width: s.width ?? 2, dashed: !!s.dashed, d };
  }));

  /** 3–4 líneas de rejilla en valores redondos (y el 0 si cae dentro). */
  grid = computed(() => {
    const { lo, hi } = this.domain();
    const raw = (hi - lo) / 3;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw) ?? raw;
    const out: { v: number; y: number }[] = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push({ v: Math.round(v * 100) / 100, y: this.y(v) });
    return out;
  });

  private active = computed(() => {
    const h = this.hover();
    if (h !== null) return h;
    const r = this.readAt();
    if (r !== null) return r;
    const first = this.series()[0]?.values ?? [];
    for (let i = first.length - 1; i >= 0; i--) if (first[i] !== null) return i;
    return null;
  });

  readLabel = computed(() => { const i = this.active(); return i === null ? '' : this.labels()[i] ?? ''; });
  readout = computed(() => {
    const i = this.active();
    if (i === null) return [];
    // La proyección continúa la serie de su color: donde las dos tienen valor, se lee solo la serie.
    const solid = (c: string) => this.series().some((o) => !o.dashed && o.color === c && o.values[i] != null);
    return this.series().filter((s) => s.values[i] != null && !(s.dashed && solid(s.color)))
      .map((s) => ({ name: s.name, color: s.color, dashed: !!s.dashed, value: s.values[i] as number }));
  });
  dots = computed(() => {
    const i = this.hover();
    if (i === null) return [];
    return this.series().filter((s) => s.values[i] != null)
      .map((s) => ({ name: s.name, color: s.color, x: this.x(i), y: this.y(s.values[i] as number) }));
  });
  ext = computed(() => {
    const v = this.series()[0]?.values ?? [];
    let mi = -1, ma = -1;
    v.forEach((x, i) => {
      if (x === null) return;
      if (mi < 0 || x < (v[mi] as number)) mi = i;
      if (ma < 0 || x > (v[ma] as number)) ma = i;
    });
    if (mi < 0 || mi === ma) return [];
    return [
      { kind: 'max', v: v[ma] as number, x: this.x(ma), y: this.y(v[ma] as number) },
      { kind: 'min', v: v[mi] as number, x: this.x(mi), y: this.y(v[mi] as number) },
    ];
  });

  move(e: PointerEvent) {
    const el = e.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    const n = this.n();
    if (!n || !r.width) return;
    const i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1))));
    if (i !== this.hover()) this.hover.set(i); // solo cuando cambia de punto: nada por fotograma
  }

  /** Sin céntimos salvo en cifras pequeñas con decimales (4,77 € no debe leerse «5 €»; 0 es «0 €»). */
  money(v: number) { return eur(v, this.cents() || (Math.abs(v) < 100 && !Number.isInteger(v)) ? '' : 'int'); }
}
