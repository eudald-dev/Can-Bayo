import { Component, computed, input } from '@angular/core';
import { BudgetItem } from './models';
import { eur } from './eur.pipe';
import { IconComponent } from './icon';

/** Medidor de un límite mensual (dataviz: «meter»).
 *  - El relleno es lo gastado; si te pasas, la escala se amplía y lo que sobra va aparte.
 *  - La marca vertical es lo que tocaría llevar gastado hoy (límite × día / días del mes).
 *  - El estado va siempre con icono y texto, nunca solo con color. */
@Component({
  selector: 'app-budget-meter',
  standalone: true,
  imports: [IconComponent],
  template: `
    <div class="meter" [class.warn]="item().nivel === 'aviso'" [class.over]="item().nivel === 'pasado'"
         role="meter" aria-valuemin="0" [attr.aria-valuemax]="item().limite" [attr.aria-valuenow]="item().gastado"
         [attr.aria-label]="label()">
      <span class="fill" [style.transform]="'scaleX(' + g().fill + ')'"></span>
      @if (g().over > 0) { <span class="extra" [style.left.%]="g().limit * 100"></span> }
      @if (g().pace !== null) { <span class="pace" [style.left.%]="g().pace! * 100"></span> }
    </div>
    <div class="legend">
      <span class="num">{{ money(item().gastado) }} <span class="muted">de {{ money(item().limite) }}</span></span>
      @switch (item().nivel) {
        @case ('pasado') { <span class="st over"><app-icon name="alert" [size]="14" [stroke]="2" /> Pasado {{ money(g().over, true) }}</span> }
        @case ('aviso') { <span class="st warn"><app-icon name="alert" [size]="14" [stroke]="2" /> Al {{ pct() }} %</span> }
        @default {
          @if (g().ritmo) { <span class="st warn">A este ritmo {{ money(item().prevision) }}</span> }
          @else { <span class="st">Quedan {{ money(g().left) }}</span> }
        }
      }
    </div>
  `,
  styles: [`
    :host { display:grid; gap:6px; }
    .meter { position:relative; height:6px; border-radius:var(--r-pill); background:var(--surface-2);
             box-shadow:inset 0 0 0 1px var(--hairline); overflow:visible; }
    .fill, .extra { position:absolute; top:0; bottom:0; left:0; border-radius:var(--r-pill); }
    .fill { right:0; transform-origin:left; background:color-mix(in srgb, var(--text) 55%, transparent);
            transition:transform var(--dur-reveal) var(--ease-out); }
    .warn .fill { background:var(--accent); }
    .over .fill { background:var(--accent); }
    .extra { right:0; margin-left:2px; background:var(--danger); }
    .pace { position:absolute; top:-4px; bottom:-4px; width:2px; margin-left:-1px; border-radius:1px; background:var(--text); }
    .legend { display:flex; justify-content:space-between; align-items:baseline; gap:8px; font-size:var(--fs-sub); }
    .legend .num { font-size:14px; white-space:nowrap; }
    .st { display:inline-flex; align-items:center; gap:4px; font:500 var(--fs-hud)/1.4 var(--font-mono);
          letter-spacing:var(--ls-hud); text-transform:uppercase; color:var(--muted); white-space:nowrap; }
    .st.warn { color:var(--accent-text); }
    .st.over { color:var(--danger); }
  `],
})
export class BudgetMeterComponent {
  item = input.required<BudgetItem>();
  /** Día del mes y días que tiene; fuera del mes en curso no se dibuja la marca. */
  dia = input(0);
  dias = input(0);

  g = computed(() => {
    const { gastado, limite, prevision } = this.item();
    const lim = limite ?? 0;
    const max = Math.max(lim, gastado, 0.01);
    const d = this.dia(), n = this.dias();
    return {
      fill: (Math.min(gastado, lim) / max).toFixed(4),
      limit: lim / max,
      over: Math.max(0, gastado - lim),
      left: Math.max(0, lim - gastado),
      pace: d && n && d < n ? (lim * d) / n / max : null,
      ritmo: !!lim && prevision > lim,
    };
  });
  pct = computed(() => Math.round((this.item().pct ?? 0) * 100));
  label = computed(() => {
    const i = this.item();
    return `${i.name}: ${eur(i.gastado)} de ${eur(i.limite)} (${this.pct()} %)`;
  });

  money(v: number | null, sign = false) { return eur(v, sign ? 'sign-int' : 'int'); }
}
