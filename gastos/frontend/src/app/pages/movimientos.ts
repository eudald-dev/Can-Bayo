import { CatIconComponent } from '../cat-icon';
import { merchantName, initial } from '../merchant';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../api.service';
import { Transaction } from '../models';
import { EurPipe } from '../eur.pipe';
import { CategorySheetComponent } from '../category-sheet';
import { IconComponent } from '../icon';
import { InViewDirective } from '../in-view';
import { StoreService, dayLabel, monogram } from '../store.service';
import { ClassifyFlow } from '../classify-prompt';

type StatusFilter = '' | 'pendiente' | 'gasto' | 'ingreso';
interface DayGroup { day: string; label: string; out: number; items: Transaction[]; }

/** Filas que se pintan por tramo: el resto se crea al acercarse al final (scroll infinito
 *  sobre datos ya descargados). Con 1.000 movimientos el primer pintado sigue siendo ligero. */
const PAGE = 60;

@Component({
  selector: 'app-movimientos',
  standalone: true,
  imports: [CatIconComponent, EurPipe, CategorySheetComponent, IconComponent, InViewDirective],
  template: `
    <div class="page">
      <header class="page-head">
        <p class="hud">
          {{ filtered().length }} movimientos@if (totalOut()) { · {{ totalOut() | eur:'int' }} gastados }@if (totalIn() && status() === 'ingreso') { · {{ totalIn() | eur:'int' }} ingresados }
        </p>
        <h1 class="wide">Movimientos</h1>
      </header>

      <div class="search">
        <app-icon name="search" [size]="18" />
        <input class="input" type="search" placeholder="Buscar comercio, concepto o categoría" enterkeyhint="search"
               aria-label="Buscar movimientos" [value]="query()" (input)="onQuery($any($event.target).value)" />
      </div>

      <div class="chips" role="group" aria-label="Filtrar por estado">
        @if (catFilter(); as c) {
          <button class="chip active" (click)="clearCat()" [attr.aria-label]="'Quitar filtro ' + c.name">
            {{ c.name }} <app-icon name="x" [size]="14" />
          </button>
        }
        @for (s of statuses; track s.id) {
          <button class="chip" [class.active]="status() === s.id" [attr.aria-pressed]="status() === s.id"
                  (click)="setStatus(s.id)">{{ s.label }}</button>
        }
      </div>

      @if (match(); as m) {
        @if (m.total > 0) {
          <div class="bulk card">
            <div class="grow">
              <b>{{ m.total }} movimiento{{ m.total === 1 ? '' : 's' }} con «{{ query().trim() }}»</b>
              <small>@if (m.pendientes) { {{ m.pendientes }} sin clasificar · }Ponlos todos en una categoría</small>
            </div>
            <button class="btn btn-sm btn-primary" (click)="openBulk(m.total)">Clasificar</button>
          </div>
        } @else if (m.generica) {
          <p class="hud bulk-hint">Escribe algo más concreto para clasificar los resultados de golpe.</p>
        }
      }

      @if (items() === null) {
        <div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>
      } @else if (filtered().length === 0) {
        <div class="card empty">
          <span class="readout">0</span>
          <b>Nada con estos filtros</b>
          <span>@if (query()) { Prueba con otra palabra o } Quita algún filtro para ver más.</span>
        </div>
      } @else {
        @for (g of groups(); track g.day) {
          <section class="lazy-block" [attr.aria-label]="g.label">
            <div class="group-head hud">
              <span>{{ g.label }}</span>
              @if (g.out) { <span>{{ -g.out | eur }}</span> }
            </div>
            <div class="list">
              @for (t of g.items; track t.id) {
                <button class="item" (click)="selected.set(t)">
                  @if (t.category) { <app-cat-icon [name]="t.category.name" [color]="t.category.color" /> }
                  @else { <span class="avatar pending" aria-hidden="true">{{ ini(t) }}</span> }
                  <div class="item-main">
                    <div class="item-title">{{ name(t) }}</div>
                    <div class="item-sub">
                      @if (t.category) { {{ t.category.name }} }
                      @else { <span class="acc">Sin clasificar</span> }
                      @if (t.bank_status === 'pending') { · En curso }
                    </div>
                  </div>
                  <span class="amount" [class.pos]="t.amount > 0">{{ t.amount | eur:'sign' }}</span>
                </button>
              }
            </div>
          </section>
        }
        @if (limit() < filtered().length) {
          <div class="more hud" (appInView)="more()">Cargando más…</div>
        } @else {
          <p class="end hud">{{ filtered().length }} movimientos</p>
        }
      }
    </div>

    <app-category-sheet [txn]="selected()" [categories]="store.categories()" [allowRemove]="true" [allowDelete]="true"
                        (picked)="assign($event.id)" (removed)="unassign()" (deleted)="remove()" (closed)="selected.set(null)" />
    <app-category-sheet [txn]="bulkTxn()" [categories]="store.categories()" [bulk]="true"
                        (picked)="bulkAssign($event)" (closed)="bulkTxn.set(null)" />
  `,
  styles: [`
    .more, .end { text-align:center; padding:12px 0 4px; }
    .bulk { display:flex; align-items:center; gap:12px; padding:12px 12px 12px 16px; background:var(--accent-soft); box-shadow:none; }
    .bulk b { display:block; font-weight:600; font-size:15px; }
    .bulk small { display:block; font-size:13px; color:var(--muted); }
    .bulk-hint { padding:0 4px; }
  `],
})
export class MovimientosPage {
  private api = inject(ApiService);
  private flow = inject(ClassifyFlow);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  store = inject(StoreService);

  /** null = primera carga sin datos en caché. */
  items = signal<Transaction[] | null>(null);
  query = signal('');
  status = signal<StatusFilter>('');
  catId = signal<number | null>(null);
  selected = signal<Transaction | null>(null);
  /** Resultados de la búsqueda que se pueden clasificar de golpe (según el servidor). */
  match = signal<{ clave: string; total: number; pendientes: number; generica: boolean } | null>(null);
  bulkTxn = signal<Transaction | null>(null);
  private matchSeq = 0;
  limit = signal(PAGE);
  mono = monogram;
  name = merchantName;
  ini = (t: Transaction) => initial(merchantName(t));
  private queryTimer: ReturnType<typeof setTimeout> | undefined;

  statuses: { id: StatusFilter; label: string }[] = [
    { id: '', label: 'Todos' },
    { id: 'gasto', label: 'Gastos' },
    { id: 'ingreso', label: 'Ingresos' },
    { id: 'pendiente', label: 'Sin clasificar' },
  ];

  catFilter = computed(() => this.store.category(this.catId()));

  /** Texto de búsqueda precalculado una vez por lista (no en cada tecla). */
  private index = computed(() =>
    (this.items() ?? []).map((t) => ({
      t, text: `${t.counterparty} ${t.description} ${t.category?.name ?? ''}`.toLocaleLowerCase('es'),
    })));

  filtered = computed(() => {
    const q = this.query().trim().toLocaleLowerCase('es');
    const st = this.status();
    const idx = this.index().filter((x) => st === 'gasto' ? x.t.amount < 0 : st === 'ingreso' ? x.t.amount > 0 : true);
    return q ? idx.filter((x) => x.text.includes(q)).map((x) => x.t) : idx.map((x) => x.t);
  });

  groups = computed(() => {
    const out: DayGroup[] = [];
    for (const t of this.filtered().slice(0, this.limit())) {
      const day = t.booking_date ?? '';
      let g = out[out.length - 1];
      if (!g || g.day !== day) { g = { day, label: dayLabel(t.booking_date), out: 0, items: [] }; out.push(g); }
      g.items.push(t);
      if (t.amount < 0) g.out -= t.amount;
    }
    return out;
  });

  totalOut = computed(() => this.filtered().reduce((s, t) => (t.amount < 0 ? s - t.amount : s), 0));
  totalIn = computed(() => this.filtered().reduce((s, t) => (t.amount > 0 ? s + t.amount : s), 0));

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

  /** La búsqueda espera a que dejes de teclear 120 ms: escribir nunca va a tirones. */
  onQuery(v: string) {
    clearTimeout(this.queryTimer);
    this.queryTimer = setTimeout(() => { this.query.set(v); this.limit.set(PAGE); this.checkMatch(v); }, 120);
  }

  /** Con 4 letras o más, pregunta cuántos movimientos contienen ese texto. */
  private checkMatch(v: string) {
    const q = v.trim();
    const n = ++this.matchSeq;
    if (q.length < 4) { this.match.set(null); return; }
    this.api.matches(q).subscribe({ next: (m) => { if (n === this.matchSeq) this.match.set(m); }, error: () => {} });
  }

  openBulk(total: number) {
    const q = this.query().trim();
    this.bulkTxn.set({ id: -1, counterparty: `«${q}»`, description: `${total} movimiento${total === 1 ? '' : 's'} contienen este texto. Elige su categoría.`,
                       amount: -1, booking_date: null, category_id: null } as unknown as Transaction);
  }

  bulkAssign(e: { id: number; learn: boolean; onlyPending?: boolean }) {
    const q = this.query().trim();
    this.bulkTxn.set(null);
    const c = this.store.category(e.id);
    this.api.moveMerchant(q, e.id, { aprender: e.learn, solo_pendientes: !!e.onlyPending }).subscribe({
      next: (r) => {
        this.store.toast(`${r.cambiados} movimiento${r.cambiados === 1 ? '' : 's'} → ${c?.name ?? 'categoría'}`);
        this.checkMatch(q);
        this.afterChange();
      },
      error: (err) => this.store.toast(err?.status === 404 ? 'No había ninguno que cambiar' : 'No se pudo clasificar. Inténtalo de nuevo.'),
    });
  }

  /** Borra el movimiento abierto; el aviso permite deshacerlo. */
  remove() {
    const t = this.selected();
    if (!t) return;
    this.selected.set(null);
    const before = this.items();
    this.store.listChange(() => this.items.update((l) => (l ?? []).filter((x) => x.id !== t.id)));
    this.api.deleteTxn(t.id).subscribe({
      next: (ref) => {
        this.store.toast('Movimiento eliminado', {
          label: 'Deshacer',
          run: () => this.api.restoreTxn(ref).subscribe({ next: () => this.afterChange(), error: () => this.store.toast('No se pudo deshacer') }),
        });
        this.afterChange();
      },
      error: () => { this.items.set(before); this.store.toast('No se pudo eliminar. Inténtalo de nuevo.'); },
    });
  }

  more() { this.limit.update((n) => n + PAGE); }

  private key() { return `mov:${this.status() === 'pendiente' ? 'pendiente' : ''}:${this.catId() ?? ''}`; }
  private shownKey = '';

  load() {
    const key = this.key();
    const cached = this.store.cached<Transaction[]>(key);
    // Al instante lo guardado; si no hay y cambia lo que se ve, esqueleto. Si es la
    // misma vista (p. ej. tras un cambio), se deja la lista actual hasta que llegue la nueva.
    if (cached) this.items.set(cached);
    else if (key !== this.shownKey) this.items.set(null);
    if (key !== this.shownKey) this.limit.set(PAGE);
    this.shownKey = key;
    const f: Record<string, string> = { limit: '1000' };
    if (this.status() === 'pendiente') f['status'] = 'pendiente';
    if (this.catId()) f['category_id'] = String(this.catId());
    this.api.transactions(f).subscribe((t) => {
      if (key === this.key()) this.items.set(this.store.remember(key, t));
    });
  }

  setStatus(s: StatusFilter) { this.status.set(s); this.limit.set(PAGE); this.load(); }
  clearCat() { this.router.navigate([], { queryParams: {} }); }

  /** Sustituye un movimiento en la lista (actualización optimista). */
  private patch(id: number, change: Partial<Transaction>) {
    this.items.update((list) => (list ?? []).map((x) => (x.id === id ? { ...x, ...change } : x)));
  }

  /** Asigna este y luego pregunta si los demás del mismo comercio van igual. */
  assign(categoryId: number) {
    const t = this.selected();
    if (!t) return;
    this.selected.set(null);
    const c = this.store.category(categoryId) ?? null;
    const prev = { category_id: t.category_id, category: t.category, status: t.status };
    this.patch(t.id, { category_id: categoryId, category: c, status: 'manual' });
    this.api.assign(t.id, categoryId, false).subscribe({
      next: async () => {
        const extra = await this.flow.followUp(t, categoryId);
        const name = c?.name ?? 'Clasificado';
        if (extra > 0) this.store.toast(`${name} · +${extra} parecido${extra === 1 ? '' : 's'}`);
        else this.store.toast(name, { label: 'Deshacer', run: () => this.revert(t.id, prev) });
        this.afterChange();
      },
      error: () => { this.patch(t.id, prev); this.store.toast('No se pudo cambiar. Inténtalo de nuevo.'); },
    });
  }

  /** Deshacer: vuelve a la categoría anterior (o a pendiente si no tenía). */
  private revert(id: number, prev: Pick<Transaction, 'category_id' | 'category' | 'status'>) {
    this.patch(id, prev);
    const req = prev.category_id ? this.api.assign(id, prev.category_id, false) : this.api.unassign(id);
    req.subscribe({ next: () => this.afterChange(), error: () => this.store.toast('No se pudo deshacer') });
  }

  unassign() {
    const t = this.selected();
    if (!t) return;
    this.selected.set(null);
    const prev = { category_id: t.category_id, category: t.category, status: t.status };
    this.patch(t.id, { category_id: null, category: null, status: 'pendiente' });
    this.api.unassign(t.id).subscribe({
      next: () => {
        this.store.toast('Vuelve a pendientes', { label: 'Deshacer', run: () => this.revert(t.id, prev) });
        this.afterChange();
      },
      error: () => { this.patch(t.id, prev); this.store.toast('No se pudo cambiar. Inténtalo de nuevo.'); },
    });
  }

  private afterChange() {
    this.store.invalidate();
    this.store.refreshPending();
    this.store.loadCategories(true);
    this.load(); // trae los parecidos que se hayan reclasificado
  }
}
