import { Component, inject, signal } from '@angular/core';
import { ApiService } from '../api.service';
import { Category, Transaction } from '../models';
import { EurPipe } from '../eur.pipe';

@Component({
  selector: 'app-movimientos',
  standalone: true,
  imports: [EurPipe],
  template: `
    <div class="page">
      <h1>Movimientos</h1>
      <div class="filters">
        <select (change)="setStatus($any($event.target).value)">
          <option value="">Todos los estados</option>
          <option value="pendiente">Pendientes</option>
          <option value="auto">Automáticos</option>
          <option value="manual">Manuales</option>
        </select>
        <select (change)="setCat($any($event.target).value)">
          <option value="">Todas las categorías</option>
          @for (c of categories(); track c.id) {
            <option [value]="c.id">{{ c.emoji }} {{ c.name }}</option>
          }
        </select>
      </div>

      <div class="list">
        @for (t of items(); track t.id) {
          <div class="row">
            <div class="d">{{ t.booking_date }}</div>
            <div class="c">
              <div class="name">{{ t.counterparty || t.description }}</div>
              @if (t.counterparty) { <div class="desc">{{ t.description }}</div> }
            </div>
            <select class="cat" (change)="reassign(t, $any($event.target).value)">
              <option value="" [selected]="!t.category_id">— sin categoría —</option>
              @for (c of categories(); track c.id) {
                <option [value]="c.id" [selected]="t.category_id === c.id">{{ c.emoji }} {{ c.name }}</option>
              }
            </select>
            <div class="st" [attr.data-s]="t.status">{{ t.status }}</div>
            <div class="a" [class.neg]="t.amount < 0">{{ t.amount | eur }}</div>
          </div>
        }
        @if (items().length === 0) { <p class="empty">No hay movimientos con estos filtros.</p> }
      </div>
    </div>
  `,
  styles: [`
    .filters { display:flex; gap:10px; margin:12px 0 16px; flex-wrap:wrap; }
    select { padding:8px 10px; border:1px solid var(--border); border-radius:8px; background:var(--surface); color:var(--text); }
    .list { display:flex; flex-direction:column; }
    .row { display:grid; grid-template-columns:100px 1fr 190px 90px 110px; gap:12px; align-items:center;
           padding:12px 8px; border-bottom:1px solid var(--border); }
    @media (max-width:820px){ .row{ grid-template-columns:1fr 1fr; } .d,.st{ display:none; } }
    .d { color:var(--muted); font-size:13px; }
    .name { font-weight:600; }
    .desc { color:var(--muted); font-size:12px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .cat { width:100%; }
    .st { font-size:12px; text-transform:uppercase; color:var(--muted); }
    .st[data-s="pendiente"]{ color:#e6a700; font-weight:600; }
    .a { text-align:right; font-variant-numeric:tabular-nums; font-weight:600; }
    .a.neg { color:#e53935; }
    .empty { color:var(--muted); padding:16px 0; }
  `],
})
export class MovimientosPage {
  private api = inject(ApiService);
  items = signal<Transaction[]>([]);
  categories = signal<Category[]>([]);
  private status = '';
  private cat = '';

  constructor() {
    this.api.categories().subscribe((c) => this.categories.set(c));
    this.load();
  }

  load() {
    const f: Record<string, string> = {};
    if (this.status) f['status'] = this.status;
    if (this.cat) f['category_id'] = this.cat;
    this.api.transactions(f).subscribe((t) => this.items.set(t));
  }

  setStatus(v: string) { this.status = v; this.load(); }
  setCat(v: string) { this.cat = v; this.load(); }

  reassign(t: Transaction, value: string) {
    if (!value) {
      this.api.unassign(t.id).subscribe(() => this.load());
    } else {
      this.api.assign(t.id, +value, true).subscribe(() => this.load());
    }
  }
}
