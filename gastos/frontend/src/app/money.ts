import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { eur } from './eur.pipe';
import { booting, splashGone } from './splash';

const PARTS = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' as unknown as boolean });
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Cifra protagonista con jerarquía: euros grandes, céntimos y símbolo pequeños
 *  ("1.234" ",56 €"), como los saldos de las apps bancarias. Con `animate`, cuenta hasta
 *  el valor nuevo (de 0 la primera vez) en ~0,7 s con frenada suave. */
@Component({
  selector: 'app-money',
  standalone: true,
  host: { class: 'money', '[attr.aria-label]': 'label()', role: 'text' },
  template: `<span aria-hidden="true">{{ parts().sign }}{{ parts().int }}<small>,{{ parts().dec }}&#8239;€</small></span>`,
  styles: [`
    :host { display: inline-block; font-family: var(--font-display); font-weight: 700;
            letter-spacing: -.035em; line-height: 1; font-variant-numeric: tabular-nums; white-space: nowrap; }
    small { font-size: .5em; font-weight: 600; letter-spacing: -.01em; color: var(--faint); margin-left: .03em; }
  `],
})
export class MoneyComponent {
  value = input(0);
  /** Muestra "+" en positivos (balances). */
  signed = input(false);
  /** Contar hasta el valor (cifras protagonistas). */
  animate = input(false);

  private shown = signal(0);
  private raf = 0;
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.destroyed = true; cancelAnimationFrame(this.raf); });
    effect(() => {
      const to = this.value() ?? 0;
      const anim = this.animate();
      untracked(() => this.tween(to, anim));
    });
  }

  private tween(to: number, anim: boolean) {
    cancelAnimationFrame(this.raf);
    const from = this.shown();
    if (!anim || reduced() || Math.abs(to - from) < 0.005) { this.shown.set(to); return; }
    // Detrás de la pantalla de arranque no se vería: cuenta cuando se retire (UI-018).
    if (booting()) {
      splashGone.then(() => { if (!this.destroyed) this.tween(this.value() ?? 0, this.animate()); });
      return;
    }
    const dur = 700, t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - k, 4); // easeOutQuart
      this.shown.set(k >= 1 ? to : from + (to - from) * e);
      if (k < 1) this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  parts = computed(() => {
    const v = this.shown();
    const [int, dec = '00'] = PARTS.format(Math.abs(v)).split(',');
    const sign = v < 0 && Math.abs(v) >= 0.005 ? '−' : this.signed() && v > 0 ? '+' : '';
    return { sign, int, dec };
  });
  // La etiqueta accesible siempre lleva el valor final, no el de la animación.
  label = computed(() => eur(this.value(), this.signed() ? 'sign' : ''));
}
