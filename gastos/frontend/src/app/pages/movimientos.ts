import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../api.service';
import { Transaction } from '../models';
import { EurPipe } from '../eur.pipe';
import { CategorySheetComponent } from '../category-sheet';
import { IconComponent } from '../icon';
import { StoreService, dayLabel } from '../store.service';

type StatusFilter = '' | 'pendiente' | 'auto' | 'manual';
interface DayGroup { day: string; label: string; out: number; items: Transaction[]; }

@Component({
  selector: 'app-movimientos',
  standalone: true,
  imports: [EurPipe, CategorySheetComponent, IconComponent],
  template: `
    <div class="page">
      <div class="page-head"><h1>Movimientos</h1></div>

      <div class="search">
        <app-icon name="search" [size]="18" />
        <input class="input" type="search" placeholder="Buscar comercio o concepto" enterkeyhint="search"
               aria-label="Buscar movimientos" [value]="query()" (input)="query.set($any($event.target).value)" />
      </div>

      <div class="chips">
        @if (catFilter(); as c) {
          <button class="chip active" (click)="clearCat()">{{ c.emoji }} {{ c.name }} <app-icon name="x" [size]="14" /></button>
        }
        @for (s of statuses; track s.id) {
          <button class="chip" [class.active]="status() === s.id" (click)="setStatus(s.id)">{{ s.label }}</button>
        }
      </div>

      @if (items() === null) {
        <div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>
      } @else if (filtered().length === 0) {
        <div class="card empty"><div class="big">🔍</div><b>Nada por aquí</b>No hay movimientos con estos filtros.</div>
      } @else {
        <div class="summary">
          <span>{{ filtered().length }} movimientos</span>
          <span class="num">Gastos {{ totalOut() | eur }}</span>
        </div>
        @for (g of groups(); track g.day) {
          <div class="lazy-block">
            <div class="group-head"><span>{{ g.label }}</span>@if (g.out) { <span class="num">−{{ g.out | eur }}</span> }</div>
            <div class="list">
              @for (t of g.items; track t.id) {
                <button class="item" (click)="selected.set(t)">
                  <span class="avatar" [class.muted]="!t.category" [style.--c]="t.category?.color">{{ t.category?.emoji || '⏳' }}</span>
                  <div class="item-main">
                    <div class="item-title">{{ t.counterparty || t.description || 'Movimiento' }}</div>
                    <div class="item-sub">{{ t.category?.name || 'Pendiente' }}@if (t.status === 'auto') { · auto }</div>
                  </div>
                  <span class="amount" [class.pos]="t.amount > 0">{{ t.amount | eur }}</span>
                </button>
              }
            </div>
          </div>
        }
      }
    </div>

    <app-category-sheet [txn]="selected()" [categories]="store.categories()" [allowRemove]="true"
                        (picked)="assign($event.id, $event.learn)" (removed)="unassign()" (closed)="selected.set(null)" />
  `,
  styles: [`
    .summary { display:flex; justify-content:space-between; font-size:13px; color:var(--muted); padding:0 4px; }
    .group-head { display:flex; justify-content:space-between; }
    .group-head .num { text-transform:none; }
  `],
})
export class MovimientosPage {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  store = inject(StoreService);

  /** null = primera carga sin datos en caché. */
  items = signal<Transaction[] | null>(null);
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
    const list = this.items() ?? [];
    const q = this.query().trim().toLowerCase();
    if (!q) return list;
    return list.filter((t) => `${t.counterparty} ${t.description} ${t.category?.name ?? ''}`.toLowerCase().includes(q));
  });

  groups = computed(() => {
    const out: DayGroup[] = [];
    for (const t of this.filtered()) {
      const day = t.booking_date ?? '';
      let g = out[out.length - 1];
      if (!g || g.day !== day) { g = { day, label: dayLabel(t.booking_date), out: 0, items: [] }; out.push(g); }
      g.items.push(t);
      if (t.amount < 0) g.out -= t.amount;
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
    effect(() => {
      // Al deslizar para actualizar (no en la carga inicial, que ya hace queryParamMap).
      if (this.store.refreshTick() > 0) untracked(() => this.load());
    });
  }

  private key() { return `mov:${this.status()}:${this.catId() ?? ''}`; }
  private shownKey = '';

  load() {
    const key = this.key();
    const cached = this.store.cached<Transaction[]>(key);
    // Al instante lo guardado; si no hay y cambia lo que se ve, esqueleto. Si es la
    // misma vista (p. ej. tras un cambio), se deja la lista actual hasta que llegue la nueva.
    if (cached) this.items.set(cached);
    else if (key !== this.shownKey) this.items.set(null);
    this.shownKey = key;
    const f: Record<string, string> = { limit: '1000' };
    if (this.status()) f['status'] = this.status();
    if (this.catId()) f['category_id'] = String(this.catId());
    this.api.transactions(f).subscribe((t) => {
      if (key === this.key()) this.items.set(this.store.remember(key, t));
    });
  }

  setStatus(s: StatusFilter) { this.status.set(s); this.load(); }
  clearCat() { this.router.navigate([], { queryParams: {} }); }

  /** Sustituye un movimiento en la lista (actualización optimista). */
  private patch(id: number, change: Partial<Transaction>) {
    this.items.update((list) => (list ?? []).map((x) => (x.id === id ? { ...x, ...change } : x)));
  }

  assign(categoryId: number, learn: boolean) {
    const t = this.selected();
    if (!t) return;
    this.selected.set(null);
    const c = this.store.category(categoryId) ?? null;
    this.patch(t.id, { category_id: categoryId, category: c, status: 'manual' });
    this.api.assign(t.id, categoryId, learn).subscribe({
      next: () => {
        this.store.toast(`Ahora en ${c?.emoji ?? ''} ${c?.name ?? ''}`.trim());
        this.afterChange();
      },
      error: () => { this.patch(t.id, t); this.store.toast('No se pudo cambiar. Inténtalo de nuevo.'); },
    });
  }

  unassign() {
    const t = this.selected();
    if (!t) return;
    this.selected.set(null);
    this.patch(t.id, { category_id: null, category: null, status: 'pendiente' });
    this.api.unassign(t.id).subscribe({
      next: () => { this.store.toast('Movido a pendientes'); this.afterChange(); },
      error: () => { this.patch(t.id, t); this.store.toast('No se pudo cambiar. Inténtalo de nuevo.'); },
    });
  }

  private afterChange() {
    this.store.invalidate();
    this.store.refreshPending();
    this.store.loadCategories(true);
    this.load(); // trae los parecidos que se hayan reclasificado
  }
}
