import { Component, inject, signal } from '@angular/core';
import { ApiService } from '../api.service';
import { Category, Transaction } from '../models';
import { EurPipe } from '../eur.pipe';

@Component({
  selector: 'app-pendientes',
  standalone: true,
  imports: [EurPipe],
  template: `
    <div class="page">
      <h1>Pendientes de clasificar</h1>
      <p class="sub">Asigna cada movimiento a una categoría. La próxima vez que aparezca un cargo
        parecido, la app lo clasificará sola.</p>

      @if (items().length === 0) {
        <div class="done">🎉 ¡Todo clasificado! No tienes movimientos pendientes.</div>
      }

      <div class="list">
        @for (t of items(); track t.id) {
          <div class="row">
            <div class="info">
              <div class="top">
                <span class="counter">{{ t.counterparty || t.description }}</span>
                <span class="amount" [class.neg]="t.amount < 0">{{ t.amount | eur }}</span>
              </div>
              <div class="meta">
                <span>{{ t.booking_date }}</span>
                @if (t.counterparty) { <span class="desc">· {{ t.description }}</span> }
                @if (t.bank_status === 'pending') { <span class="tag">pendiente en banco</span> }
              </div>
            </div>
            <div class="assign">
              <select #sel>
                <option value="">Elegir categoría…</option>
                @for (c of categories(); track c.id) {
                  <option [value]="c.id">{{ c.emoji }} {{ c.name }}</option>
                }
              </select>
              <button (click)="assign(t, +sel.value)" [disabled]="!sel.value">Asignar</button>
            </div>
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    .sub { color:var(--muted); max-width:640px; }
    .done { background:#e8f5e9; color:#2e7d32; padding:16px; border-radius:12px; margin-top:16px; }
    .list { display:flex; flex-direction:column; gap:10px; margin-top:16px; }
    .row { display:flex; justify-content:space-between; align-items:center; gap:16px; flex-wrap:wrap;
           background:var(--surface); border:1px solid var(--border); border-radius:12px; padding:14px 16px; }
    .info { flex:1; min-width:220px; }
    .top { display:flex; justify-content:space-between; gap:12px; }
    .counter { font-weight:600; }
    .amount { font-variant-numeric:tabular-nums; font-weight:700; }
    .amount.neg { color:#e53935; }
    .meta { color:var(--muted); font-size:13px; margin-top:4px; display:flex; gap:6px; flex-wrap:wrap; }
    .desc { overflow:hidden; text-overflow:ellipsis; }
    .tag { background:var(--border); border-radius:6px; padding:1px 6px; font-size:11px; }
    .assign { display:flex; gap:8px; }
    select { padding:8px 10px; border:1px solid var(--border); border-radius:8px; background:var(--bg); color:var(--text); }
    button { padding:8px 14px; border:none; border-radius:8px; background:var(--accent); color:#fff; cursor:pointer; }
    button:disabled { opacity:.4; cursor:default; }
  `],
})
export class PendientesPage {
  private api = inject(ApiService);
  items = signal<Transaction[]>([]);
  categories = signal<Category[]>([]);

  constructor() {
    this.api.categories().subscribe((c) => this.categories.set(c));
    this.load();
  }

  load() {
    this.api.pendientes().subscribe((t) => this.items.set(t));
  }

  assign(t: Transaction, categoryId: number) {
    if (!categoryId) return;
    this.api.assign(t.id, categoryId, true).subscribe(() => {
      this.items.update((list) => list.filter((x) => x.id !== t.id));
    });
  }
}
