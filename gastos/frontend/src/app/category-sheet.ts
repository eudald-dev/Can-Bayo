import { Component, computed, effect, input, output, signal } from '@angular/core';
import { Category, Transaction } from './models';
import { EurPipe } from './eur.pipe';
import { IconComponent } from './icon';
import { dayLabel } from './store.service';

const CLOSE_AT = 110; // px arrastrados hacia abajo para cerrar

/** Hoja inferior para asignar categoría (táctil, se cierra arrastrando hacia abajo). */
@Component({
  selector: 'app-category-sheet',
  standalone: true,
  imports: [EurPipe, IconComponent],
  host: { '(document:keydown.escape)': 'close()' },
  template: `
    @if (txn(); as t) {
      <div class="sheet-backdrop" (click)="close()" [style.opacity]="1 - dragY() / 400"></div>
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Elegir categoría"
           [class.dragging]="dragging()" [style.transform]="dragY() ? 'translateY(' + dragY() + 'px)' : null"
           (touchstart)="onStart($event)" (touchmove)="onMove($event)" (touchend)="onEnd()" (touchcancel)="onEnd()">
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
            <button class="tile" [class.sel]="c.id === t.category_id" (click)="pick(c.id)">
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
    .sheet.dragging { transition:none; animation:none; }
    .sheet:not(.dragging) { transition:transform .28s var(--ease); }
    .head { display:flex; align-items:center; gap:12px; padding:0 4px 14px; border-bottom:1px solid var(--border); margin-bottom:14px; }
    .grid { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; }
    @media (min-width:420px){ .grid{ grid-template-columns:repeat(4,1fr); } }
    @media (min-width:640px){ .grid{ grid-template-columns:repeat(5,1fr); } }
    @media (min-width:900px){ .grid{ grid-template-columns:repeat(4,1fr); } }
    .tile { display:flex; flex-direction:column; align-items:center; gap:6px; padding:10px 4px; min-height:84px;
            border:1px solid var(--border); border-radius:16px; background:var(--surface); transition:transform .1s; }
    .tile:active { transform:scale(.96); background:var(--surface-2); }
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
  dragY = signal(0);
  dragging = signal(false);
  day = dayLabel;
  private startY = 0;
  private active = false;

  /** Primero las del tipo adecuado (gasto/ingreso) y, dentro, las que más usas. */
  ordered = computed(() => {
    const t = this.txn();
    const wanted = t && t.amount > 0 ? 'ingreso' : 'gasto';
    return [...this.categories()].sort(
      (a, b) =>
        Number(b.kind === wanted) - Number(a.kind === wanted) ||
        (b.uso ?? 0) - (a.uso ?? 0) ||
        a.name.localeCompare(b.name, 'es'),
    );
  });

  constructor() {
    // Mientras la hoja está abierta, el fondo no se desplaza.
    effect(() => {
      const open = !!this.txn();
      document.body.style.overflow = open ? 'hidden' : '';
      if (open) { this.dragY.set(0); this.dragging.set(false); }
    });
  }

  pick(id: number) {
    try { navigator.vibrate?.(10); } catch { /* sin soporte */ }
    this.picked.emit({ id, learn: this.learn() });
  }

  close() {
    if (this.txn()) this.closed.emit();
  }

  // ---- Arrastrar hacia abajo para cerrar ----
  onStart(e: TouchEvent) {
    const sheet = e.currentTarget as HTMLElement;
    this.active = sheet.scrollTop <= 0; // solo si el contenido está arriba del todo
    this.startY = e.touches[0].clientY;
  }
  onMove(e: TouchEvent) {
    if (!this.active) return;
    const dy = e.touches[0].clientY - this.startY;
    if (dy <= 0) { if (this.dragging()) { this.dragY.set(0); } return; }
    this.dragging.set(true);
    this.dragY.set(dy);
  }
  onEnd() {
    if (!this.active) return;
    this.active = false;
    this.dragging.set(false);
    if (this.dragY() > CLOSE_AT) {
      this.dragY.set(0);
      this.closed.emit();
    } else {
      this.dragY.set(0);
    }
  }
}
