import { Component, computed, input, output, signal } from '@angular/core';
import { DashboardCategory } from './models';
import { eur } from './eur.pipe';

interface Arc { key: string; name: string; color: string; total: number; pct: number; d: string; id: number | null; }

const R = 80;         // radio medio del anillo
const W = 22;         // grosor
const GAP = 0.012;    // separación entre trozos (radianes por lado)
const MAX = 8;        // a partir de aquí, «Resto»

/** Anillo con el reparto del gasto por categoría. En el centro, el total o la categoría
 *  tocada (porcentaje e importe). SVG puro: sin librerías y nítido en cualquier pantalla. */
@Component({
  selector: 'app-donut-chart',
  standalone: true,
  template: `
    <div class="wrap">
      <svg viewBox="0 0 200 200" role="img" [attr.aria-label]="'Reparto del gasto: ' + summary()">
        <circle cx="100" cy="100" [attr.r]="R" fill="none" stroke="var(--surface-2)" [attr.stroke-width]="W" />
        @for (a of arcs(); track a.key; let i = $index) {
          <path [attr.d]="a.d" fill="none" [attr.stroke]="a.color" pathLength="100" [style.--i]="i"
                [class.dim]="active() && active() !== a.key" [class.on]="active() === a.key" (click)="toggle(a.key)" />
        }
      </svg>
      <button type="button" class="center" (click)="open()" [disabled]="!current()?.id">
        @if (current(); as c) {
          @for (k of [c.key]; track k) {
            <span class="c-k">{{ c.name }}</span>
            <span class="c-v">{{ money(c.total) }}</span>
            <span class="c-p">{{ c.pct }} % del gasto · ver</span>
          }
        } @else {
          <span class="c-k">{{ label() }}</span>
          <span class="c-v">{{ money(total()) }}</span>
          <span class="c-p">{{ data().length }} categorías</span>
        }
      </button>
    </div>
  `,
  styles: [`
    .wrap { position:relative; width:min(100%, 260px); margin:0 auto; aspect-ratio:1; }
    svg { width:100%; height:100%; transform:rotate(-90deg); overflow:visible; }
    /* Cada trozo se dibuja al aparecer, uno detrás de otro */
    path { cursor:pointer; stroke-width:22px; stroke-dasharray:100 100; stroke-dashoffset:0;
           transition:opacity var(--dur-fast) var(--ease-out-ui), stroke-width var(--dur-fast) var(--ease-out-ui),
                      stroke-dashoffset 900ms var(--ease-out) calc(var(--i) * 70ms); }
    @starting-style { path { stroke-dashoffset:100; } }
    path.dim { opacity:.22; }
    path.on { stroke-width:28px; }
    .center > * { animation: fade var(--dur-fast) var(--ease-out) both; }
    @keyframes fade { from { opacity:0; transform:translateY(3px); } }
    .center { position:absolute; inset:24%; border-radius:50%; border:0; background:transparent; color:inherit;
              display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; text-align:center; padding:0; }
    .c-k { font-size:13px; font-weight:600; color:var(--muted); max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .c-v { font-size:22px; font-weight:700; letter-spacing:-.02em; font-variant-numeric:tabular-nums; }
    .c-p { font-size:12.5px; color:var(--muted); }
  `],
})
export class DonutChartComponent {
  data = input<DashboardCategory[]>([]);
  label = input('Gastado');
  /** Tocar el centro con una categoría elegida abre su detalle. */
  openCategory = output<number>();
  readonly R = R;
  readonly W = W;
  active = signal<string | null>(null);

  total = computed(() => this.data().reduce((s, c) => s + Math.max(0, c.total), 0));

  private slices = computed(() => {
    const rows = this.data().filter((c) => c.total > 0).sort((a, b) => b.total - a.total);
    const head = rows.slice(0, MAX).map((c) => ({ key: c.category_name, name: c.category_name, color: c.color || '#9ca3af', total: c.total, id: c.category_id }));
    const rest = rows.slice(MAX).reduce((s, c) => s + c.total, 0);
    if (rest > 0) head.push({ key: '__resto', name: 'Resto', color: '#cbd5e1', total: rest, id: null });
    return head;
  });

  arcs = computed<Arc[]>(() => {
    const t = this.total() || 1;
    let a0 = 0;
    return this.slices().map((s) => {
      const sweep = (s.total / t) * Math.PI * 2;
      const gap = this.slices().length > 1 ? Math.min(GAP, sweep / 4) : 0;
      const d = arc(a0 + gap, a0 + sweep - gap);
      a0 += sweep;
      return { ...s, pct: Math.round((s.total / t) * 100), d };
    });
  });

  current = computed(() => this.arcs().find((a) => a.key === this.active()) ?? null);
  summary = computed(() => this.arcs().map((a) => `${a.name} ${a.pct} %`).join(', '));

  toggle(key: string) { this.active.set(this.active() === key ? null : key); }
  open() { const c = this.current(); if (c?.id != null) this.openCategory.emit(c.id); }
  money(v: number) { return eur(v, 'int'); }
}

function arc(a0: number, a1: number): string {
  if (a1 - a0 >= Math.PI * 2 - 1e-6) a1 = a0 + Math.PI * 2 - 1e-4; // círculo completo
  const x0 = 100 + R * Math.cos(a0), y0 = 100 + R * Math.sin(a0);
  const x1 = 100 + R * Math.cos(a1), y1 = 100 + R * Math.sin(a1);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${R} ${R} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
