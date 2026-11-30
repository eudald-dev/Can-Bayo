import { Component, computed, input, output, signal } from '@angular/core';
import { Category, Transaction } from './models';
import { EurPipe } from './eur.pipe';
import { IconComponent } from './icon';
import { dayLabel } from './store.service';

/** Hoja inferior para asignar categoría a un movimiento (táctil, en cuadrícula). */
@Component({
  selector: 'app-category-sheet',
  standalone: true,
  imports: [EurPipe, IconComponent],
  template: `
    @if (txn(); as t) {
      <div class="sheet-backdrop" (click)="closed.emit()"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Elegir categoría">
        <div class="grabber"></div>
        <div class="head">
          <div class="item-main">
            <div class="item-title">{{ t.counterparty || t.description || 'Movimiento' }}</div>
            <div class="item-sub">{{ day(t.booking_date) }}@if (t.counterparty && t.description) { · {{ t.description }} }</div>
          </div>
          <span class="amount" [class.pos]="t.amount > 0">{{ t.amount | eur }}</span>
        </div>

        <div class="grid">
          @for (c of ordered(); track c.id) {
            <button class="tile" [class.sel]="c.id === t.category_id" (click)="picked.emit({ id: c.id, learn: learn() })">
              <span class="avatar" [style.--c]="c.color">{{ c.emoji || '🏷️' }}</span>
              <span class="lbl">{{ c.name }}</span>
            </button>
          }
        </div>

        <label class="switch">
          <span>Recordar para cargos parecidos</span>
          <input type="checkbox" [checked]="learn()" (change)="learn.set($any($event.target).checked)" />
        </label>

        @if (allowRemove() && t.category_id) {
          <button class="btn btn-ghost btn-danger btn-block" (click)="removed.emit()">
            <app-icon name="x" [size]="18" /> Quitar categoría (volver a pendiente)
          </button>
        }
      </div>
    }
  `,
  styles: [`
    .head { display:flex; align-items:center; gap:12px; padding:0 4px 14px; border-bottom:1px solid var(--border); margin-bottom:14px; }
    .grid { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; }
    @media (min-width:420px){ .grid{ grid-template-columns:repeat(4,1fr); } }
    .tile { display:flex; flex-direction:column; align-items:center; gap:6px; padding:10px 4px; min-height:84px;
            border:1px solid var(--border); border-radius:16px; background:var(--surface); }
    .tile:active { transform:scale(.97); background:var(--surface-2); }
    .tile.sel { border-color:var(--accent); background:var(--accent-soft); }
    .lbl { font-size:12px; font-weight:600; text-align:center; line-height:1.2; }
    .switch { margin-top:10px; font-size:15px; }
  `],
})
export class CategorySheetComponent {
  txn = input<Transaction | null>(null);
  categories = input<Category[]>([]);
  allowRemove = input(false);
  picked = output<{ id: number; learn: boolean }>();
  removed = output<void>();
  closed = output<void>();
  learn = signal(true);
  day = dayLabel;

  /** Si es un ingreso, primero las categorías de ingreso; si es gasto, las de gasto. */
  ordered = computed(() => {
    const t = this.txn();
    const wanted = t && t.amount > 0 ? 'ingreso' : 'gasto';
    return [...this.categories()].sort((a, b) => Number(b.kind === wanted) - Number(a.kind === wanted));
  });
}
