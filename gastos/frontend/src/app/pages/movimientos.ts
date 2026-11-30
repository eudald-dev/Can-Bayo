import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../api.service';
import { Transaction } from '../models';
import { EurPipe } from '../eur.pipe';
import { CategorySheetComponent } from '../category-sheet';
import { IconComponent } from '../icon';
import { StoreService, dayLabel } from '../store.service';

type StatusFilter = '' | 'pendiente' | 'auto' | 'manual';

@Component({
  selector: 'app-movimientos',
  standalone: true,
  imports: [EurPipe, CategorySheetComponent, IconComponent],
  template: `
    <div class="page">
      <div class="page-head"><h1>Movimientos</h1></div>

      <div class="search">
        <app-icon name="search" [size]="18" />
        <input class="input" type="search" placeholder="Buscar comercio o concepto"
               [value]="query()" (input)="query.set($any($event.target).value)" />
      </div>

      <div class="chips">
        @if (catFilter(); as c) {
          <button class="chip active" (click)="clearCat()">{{ c.emoji }} {{ c.name }} <app-icon name="x" [size]="14" /></button>
        }
        @for (s of statuses; track s.id) {
          <button class="chip" [class.active]="status() === s.id" (click)="setStatus(s.id)">{{ s.label }}</button>
        }
      </div>

      @if (loading()) {
        <div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>
      } @else if (filtered().length === 0) {
        <div class="card empty"><div class="big">🔍</div><b>Nada por aquí</b>No hay movimientos con estos filtros.</div>
      } @else {
        <div class="summary">
          <span>{{ filtered().length }} movimientos</span>
          <span class="num">Gastos {{ totalOut() | eur }}</span>
        </div>
        @for (g of groups(); track g.day) {
          <div class="group-head">{{ g.label }}</div>
          <div class="list">
            @for (t of g.items; track t.id) {
              <button class="item" (click)="selected.set(t)">
                <span class="avatar" [class.muted]="!t.category" [style.--c]="t.category?.color">{{ t.category?.emoji || '⏳' }}</span>
                <div class="item-main">
                  <div class="item-title">{{ t.counterparty || t.description || 'Movimiento' }}</div>
                  <div class="item-sub">
                    {{ t.category?.name || 'Pendiente' }}@if (t.status === 'auto') { · auto }
                  </div>
                </div>
                <span class="amount" [class.pos]="t.amount > 0">{{ t.amount | eur }}</span>
              </button>
            }
          </div>
        }
      }
    </div>

    <app-category-sheet [txn]="selected()" [categories]="store.categories()" [allowRemove]="true"
                        (picked)="assign($event.id, $event.learn)" (removed)="unassign()" (closed)="selected.set(null)" />
  `,
  styles: [`.summary { display:flex; justify-content:space-between; font-size:13px; color:var(--muted); padding:0 4px; }`],
})
export class MovimientosPage {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  store = inject(StoreService);

  items = signal<Transaction[]>([]);
  loading = signal(true);
  query = signal('');
  status = signal<StatusFilter>('');
  catId = signal<number | null>(null);
  selected = signal<Transaction | null>(null);

  statuses: { id: StatusFilter; label: string }[] = [
    { id: '', label: 'Todos' },
    { id: 'pendiente', label: 'Pendientes' },
    { id: 'auto', label: 'Automáticos' },
    { id: 'manual', label: 'Manuales' },
  ];

  catFilter = computed(() => this.store.category(this.catId()));

  filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return this.items();
    return this.items().filter((t) =>
      `${t.counterparty} ${t.description} ${t.category?.name ?? ''}`.toLowerCase().includes(q));
  });

  groups = computed(() => {
    const out: { day: string; label: string; items: Transaction[] }[] = [];
    for (const t of this.filtered()) {
      const day = t.booking_date ?? '';
      let g = out[out.length - 1];
      if (!g || g.day !== day) { g = { day, label: dayLabel(t.booking_date), items: [] }; out.push(g); }
      g.items.push(t);
    }
    return out;
  });

  totalOut = computed(() => this.filtered().reduce((s, t) => (t.amount < 0 ? s - t.amount : s), 0));

  constructor() {
    this.store.loadCategories();
    this.route.queryParamMap.subscribe((p) => {
      const c = p.get('cat');
      this.catId.set(c ? Number(c) : null);
      this.load();
    });
  }

  load() {
    const f: Record<string, string> = { limit: '1000' };
    if (this.status()) f['status'] = this.status();
    if (this.catId()) f['category_id'] = String(this.catId());
    this.api.transactions(f).subscribe((t) => { this.items.set(t); this.loading.set(false); });
  }

  setStatus(s: StatusFilter) { this.status.set(s); this.load(); }
  clearCat() { this.router.navigate([], { queryParams: {} }); }

  assign(categoryId: number, learn: boolean) {
    const t = this.selected();
    if (!t) return;
    this.selected.set(null);
    this.api.assign(t.id, categoryId, learn).subscribe(() => {
      const c = this.store.category(categoryId);
      this.store.toast(`Ahora en ${c?.emoji ?? ''} ${c?.name ?? ''}`.trim());
      this.store.refreshPending();
      this.load();
    });
  }

  unassign() {
    const t = this.selected();
    if (!t) return;
    this.selected.set(null);
    this.api.unassign(t.id).subscribe(() => {
      this.store.toast('Movido a pendientes');
      this.store.refreshPending();
      this.load();
    });
  }
}
