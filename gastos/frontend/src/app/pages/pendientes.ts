import { Component, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../api.service';
import { Transaction } from '../models';
import { EurPipe } from '../eur.pipe';
import { CategorySheetComponent } from '../category-sheet';
import { StoreService, dayLabel } from '../store.service';

@Component({
  selector: 'app-pendientes',
  standalone: true,
  imports: [EurPipe, CategorySheetComponent, RouterLink],
  template: `
    <div class="page">
      <div class="page-head"><h1>Pendientes</h1></div>

      @if (items() === null) {
        <div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>
      } @else if (items()!.length === 0) {
        <div class="card empty">
          <div class="big">🎉</div>
          <b>¡Todo clasificado!</b>
          No tienes movimientos pendientes.
          <div style="margin-top:16px"><a class="btn btn-sm" routerLink="/">Ver resumen</a></div>
        </div>
      } @else {
        <p class="lead">Toca un movimiento y elige su categoría. La app recordará los cargos parecidos.</p>
        <div class="list">
          @for (t of items(); track t.id) {
            <button class="item" (click)="selected.set(t)">
              <span class="avatar muted">⏳</span>
              <div class="item-main">
                <div class="item-title">{{ t.counterparty || t.description || 'Movimiento' }}</div>
                <div class="item-sub">{{ day(t.booking_date) }}@if (t.counterparty && t.description) { · {{ t.description }} }</div>
              </div>
              <div class="item-end">
                <div class="amount" [class.pos]="t.amount > 0">{{ t.amount | eur }}</div>
                @if (t.bank_status === 'pending') { <span class="badge warn">en curso</span> }
              </div>
            </button>
          }
        </div>
      }
    </div>

    <app-category-sheet [txn]="selected()" [categories]="store.categories()"
                        (picked)="assign($event.id, $event.learn)" (closed)="selected.set(null)" />
  `,
})
export class PendientesPage {
  private api = inject(ApiService);
  store = inject(StoreService);
  /** null = cargando por primera vez (sin nada en caché). */
  items = signal<Transaction[] | null>(this.store.cached('pend') ?? null);
  selected = signal<Transaction | null>(null);
  day = dayLabel;

  constructor() {
    effect(() => {
      this.store.refreshTick();
      untracked(() => this.load());
    });
  }

  load() {
    this.store.loadCategories();
    this.api.pendientes().subscribe((t) => {
      this.items.set(this.store.remember('pend', t));
      this.store.pendingCount.set(t.length);
    });
  }

  assign(categoryId: number, learn: boolean) {
    const t = this.selected();
    if (!t) return;
    this.selected.set(null);
    const before = this.items() ?? [];
    // Optimista: desaparece de la lista al momento.
    this.items.set(before.filter((x) => x.id !== t.id));
    this.store.pendingCount.set(before.length - 1);
    this.api.assign(t.id, categoryId, learn).subscribe({
      next: () => {
        this.store.invalidate();
        // El backend aplica lo aprendido a otros pendientes parecidos: recargamos.
        this.api.pendientes().subscribe((list) => {
          this.items.set(this.store.remember('pend', list));
          this.store.pendingCount.set(list.length);
          const extra = before.length - 1 - list.length;
          const c = this.store.category(categoryId);
          const name = `${c?.emoji ?? ''} ${c?.name ?? ''}`.trim();
          this.store.toast(extra > 0 ? `Asignado a ${name} (+${extra} parecidos)` : `Asignado a ${name}`);
          this.store.loadCategories(true); // actualiza el orden por uso
        });
      },
      error: () => {
        this.items.set(before);
        this.store.pendingCount.set(before.length);
        this.store.toast('No se pudo asignar. Inténtalo de nuevo.');
      },
    });
  }
}
