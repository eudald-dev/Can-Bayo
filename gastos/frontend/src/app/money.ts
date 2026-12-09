import { Component, computed, input } from '@angular/core';
import { eur } from './eur.pipe';

const PARTS = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' as unknown as boolean });

/** Cifra protagonista con jerarquía: euros grandes, céntimos y símbolo pequeños
 *  ("1.234" ",56 €"), como los saldos de las apps bancarias. */
@Component({
  selector: 'app-money',
  standalone: true,
  host: { class: 'money', '[attr.aria-label]': 'label()', role: 'text' },
  template: `<span aria-hidden="true">{{ parts().sign }}{{ parts().int }}<small>,{{ parts().dec }}&#8239;€</small></span>`,
  styles: [`
    :host { display: inline-block; font-family: var(--font-display); font-stretch: 112%; font-weight: 700;
            letter-spacing: -.045em; line-height: .9; font-variant-numeric: tabular-nums; white-space: nowrap; }
    small { font-size: .42em; font-weight: 600; letter-spacing: -.01em; color: var(--muted); margin-left: .04em; }
  `],
})
export class MoneyComponent {
  value = input(0);
  /** Muestra "+" en positivos (balances). */
  signed = input(false);

  parts = computed(() => {
    const v = this.value() ?? 0;
    const [int, dec = '00'] = PARTS.format(Math.abs(v)).split(',');
    const sign = v < 0 && Math.abs(v) >= 0.005 ? '−' : this.signed() && v > 0 ? '+' : '';
    return { sign, int, dec };
  });
  label = computed(() => eur(this.value(), this.signed() ? 'sign' : ''));
}
