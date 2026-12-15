import { CatIconComponent } from '../cat-icon';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiService } from '../api.service';
import { CategoryDetail, Merchant } from '../models';
import { BudgetMeterComponent } from '../budget-meter';
import { CategorySheetComponent } from '../category-sheet';
import { EurPipe, eur } from '../eur.pipe';
import { FlowChartComponent } from '../flow-chart';
import { IconComponent } from '../icon';
import { MoneyComponent } from '../money';
import { PERIODS, Period, isPeriod, periodLabel, periodRange, prevLabel } from '../period';
import { StoreService } from '../store.service';

/** Todo de una categoría: cuánto (entra, sale y neto), cómo va mes a mes, en qué comercios
 *  y su límite. Desde aquí se puede mover un comercio entero a otra categoría. */
@Component({
  selector: 'app-categoria',
  standalone: true,
  imports: [CatIconComponent, RouterLink, EurPipe, BudgetMeterComponent, CategorySheetComponent, FlowChartComponent, IconComponent, MoneyComponent],
  template: `
    <div class="page">
      <header class="page-head">
        <a class="link back" routerLink="/" [queryParams]="{}"><app-icon name="back" [size]="14" [stroke]="2" /> Resumen</a>
        @if (d(); as d) {
          <div class="title">
            <app-cat-icon [name]="d.category.name" [color]="d.category.color" />
            <h1 class="wide">{{ d.category.name }}</h1>
          </div>
        } @else { <h1 class="wide">&nbsp;</h1> }
      </header>

      <div class="chips" role="tablist" aria-label="Periodo">
        @if (period() === 'sel') {
          <button class="chip active" (click)="setPeriod('mes')" aria-label="Quitar filtro de mes">
            <span class="cap">{{ label() }}</span> <app-icon name="x" [size]="14" />
          </button>
        }
        @for (p of periods; track p.id) {
          <button class="chip" role="tab" [class.active]="period() === p.id" [attr.aria-selected]="period() === p.id"
                  (click)="setPeriod(p.id)">{{ p.label }}</button>
        }
      </div>

      @if (d(); as d) {
        <section class="card card-pad hero" aria-label="Resumen de la categoría">
          <p class="hud">{{ income() ? 'Ingresado' : 'Gastado' }} · <span class="cap">{{ label() }}</span></p>
          <app-money class="hero-n" [value]="d.total" [animate]="true" />
          @if (d.anterior !== null) {
            <p class="hud">{{ d.total - d.anterior | eur:'sign-int' }} vs {{ prev() }} ({{ d.anterior | eur:'int' }})</p>
          }
          @if (d.entradas && d.salidas) {
            <dl class="stats">
              <div><dt class="hud">Sale</dt><dd class="num">{{ d.salidas | eur:'int' }}</dd></div>
              <div><dt class="hud">Entra</dt><dd class="num">{{ d.entradas | eur:'int' }}</dd></div>
              <div><dt class="hud">Neto</dt><dd class="num">{{ d.neto | eur:'sign-int' }}</dd></div>
            </dl>
          }
          <dl class="stats">
            <div><dt class="hud">Movimientos</dt><dd class="num">{{ d.count }}</dd></div>
            <div><dt class="hud">Ticket medio</dt><dd class="num">{{ d.ticket_medio | eur }}</dd></div>
            <div><dt class="hud">El mayor</dt><dd class="num">{{ d.maximo | eur:'int' }}</dd></div>
          </dl>
        </section>

        @if (d.presupuesto; as b) {
          <section>
            <h2>Límite del mes</h2>
            <div class="card card-pad stack">
              <app-budget-meter [item]="b" [dia]="today.getDate()" [dias]="daysInMonth" />
              <a class="link" routerLink="/presupuestos" [queryParams]="{ cat: d.category.id }">Cambiar el límite</a>
            </div>
          </section>
        } @else if (d.category.kind === 'gasto') {
          <div class="list">
            <a class="item" routerLink="/presupuestos" [queryParams]="{ cat: d.category.id }">
              <span class="avatar ic"><app-icon name="target" [size]="20" /></span>
              <div class="item-main"><div class="item-title">Poner un límite al mes</div><div class="item-sub">Te aviso al 80 % y al pasarte</div></div>
              <app-icon name="chevron" [size]="18" />
            </a>
          </div>
        }

        <section>
          <h2>Mes a mes</h2>
          <div class="card card-pad">
            <app-flow-chart [data]="d.meses" [color]="d.category.color" [selected]="selectedMonth()"
                            [inLabel]="income() ? 'Ingresado' : 'Entra'" [outLabel]="income() ? 'Sale' : 'Gastado'"
                            (selectMonth)="selectMonth($event)" />
          </div>
        </section>

        @if (d.comercios.length) {
          <section>
            <h2>Dónde</h2>
            <div class="list">
              @for (m of d.comercios; track m.clave) {
                <div class="item merchant">
                  <div class="item-main">
                    <div class="line"><span class="item-title">{{ m.nombre }}</span><span class="amount">{{ m.total | eur }}</span></div>
                    <div class="bar"><span [style.--v]="m.total / maxMerchant()" [style.--c]="d.category.color"></span></div>
                    <div class="item-sub hud">{{ m.count }} mov · {{ share(m.total) }} %</div>
                  </div>
                  @if (!m.clave.startsWith('bizum:')) {
                    <button type="button" class="btn btn-sm btn-ghost" (click)="moving.set(m)" [attr.aria-label]="'Mover todo ' + m.nombre + ' a otra categoría'">Mover</button>
                  }
                </div>
              }
            </div>
          </section>
        }

        <a class="btn btn-block" routerLink="/movimientos" [queryParams]="{ cat: d.category.id }">
          <app-icon name="list" [size]="18" /> Ver sus movimientos
        </a>
      } @else {
        <div class="skeleton" style="height:200px"></div><div class="skeleton" style="height:220px"></div>
      }
    </div>

    <app-category-sheet [txn]="sheetTxn()" [categories]="store.categories()" [merchantMode]="true"
                        (picked)="moveTo($event.id)" (closed)="moving.set(null)" />
  `,
  styles: [`
    .avatar.ic { background:var(--accent-soft); color:var(--accent-text); }
    .back { display:inline-flex; align-items:center; gap:4px; justify-self:start; min-height:32px; text-decoration:none; }
    .title { display:flex; align-items:center; gap:12px; min-width:0; }
    .title h1 { overflow-wrap:anywhere; }
    .cap { text-transform:capitalize; }
    section { display:flex; flex-direction:column; gap:12px; }
    .hero { display:grid; gap:10px; }
    .hero-n { font-size:clamp(44px, 13vw, 64px); }
    .stats { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:10px; margin:0; }
    .stats div { border-top:1px solid var(--line); padding-top:8px; min-width:0; }
    .stats dd { margin:4px 0 0; font-size:17px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .line { display:flex; justify-content:space-between; gap:8px; margin-bottom:7px; }
    .merchant .item-sub { margin-top:6px; font-size:10.5px; }
  `],
})
export class CategoriaPage {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  store = inject(StoreService);
  periods = PERIODS;
  today = new Date();
  daysInMonth = new Date(this.today.getFullYear(), this.today.getMonth() + 1, 0).getDate();

  id = signal(0);
  period = signal<Period>('mes');
  selectedMonth = signal<string | null>(null);
  d = signal<CategoryDetail | null>(null);
  moving = signal<Merchant | null>(null);

  label = computed(() => periodLabel(this.period(), this.selectedMonth()));
  prev = computed(() => prevLabel(this.period()));
  income = computed(() => this.d()?.category.kind === 'ingreso');
  maxMerchant = computed(() => Math.max(1, ...(this.d()?.comercios.map((m) => m.total) ?? [])));
  /** La hoja de categorías espera un movimiento: se le pasa uno «de mentira» con el comercio. */
  sheetTxn = computed(() => {
    const m = this.moving(), d = this.d();
    if (!m || !d) return null;
    return {
      id: -1, account_id: '', booking_date: null, amount: -m.total, currency: 'EUR',
      description: `Mover los ${m.count} movimientos de este comercio`, counterparty: m.nombre,
      bank_status: 'booked', status: 'manual' as const, category_id: d.category.id, category: d.category,
    };
  });

  constructor() {
    this.route.paramMap.subscribe((p) => {
      this.id.set(Number(p.get('id')));
      const q = this.route.snapshot.queryParamMap;
      const per = q.get('p');
      this.period.set(isPeriod(per) ? per : 'mes');
      this.selectedMonth.set(this.period() === 'sel' ? q.get('mes') : null);
      this.d.set(null);
      this.load();
    });
    effect(() => {
      this.store.refreshTick();
      untracked(() => { if (this.d()) this.load(); });
    });
  }

  load() {
    const id = this.id();
    if (!id) return;
    const [desde, hasta] = periodRange(this.period(), this.selectedMonth());
    const key = `cat:${id}:${desde}:${hasta}`;
    const cached = this.store.cached<CategoryDetail>(key);
    if (cached) this.d.set(cached);
    this.api.categoryDetail(id, desde, hasta).subscribe({
      next: (d) => { if (id === this.id()) this.d.set(this.store.remember(key, d)); },
      error: () => this.store.toast('No se pudo cargar la categoría'),
    });
  }

  setPeriod(p: Period) {
    this.period.set(p);
    if (p !== 'sel') this.selectedMonth.set(null);
    this.load();
  }

  selectMonth(mes: string) {
    if (mes === this.selectedMonth()) return this.setPeriod('mes');
    this.selectedMonth.set(mes);
    this.setPeriod('sel');
  }

  /** Mover un comercio entero (p. ej. todo «Catering Sol») a otra categoría. */
  moveTo(categoryId: number) {
    const m = this.moving();
    this.moving.set(null);
    if (!m || categoryId === this.id()) return;
    const c = this.store.category(categoryId);
    this.api.moveMerchant(m.clave, categoryId).subscribe({
      next: (r) => {
        this.store.invalidate();
        this.store.loadCategories(true);
        this.load();
        this.store.toast(`${r.cambiados} de ${m.nombre} → ${c?.name ?? 'categoría'}`);
      },
      error: (e) => this.store.toast(e?.error?.detail || 'No se pudo mover'),
    });
  }

  /** Parte de cada comercio sobre lo que sale (o entra, si es de ingresos) en bruto: en una
   *  categoría mixta el neto es más pequeño que lo de un solo comercio. */
  share(total: number) {
    const d = this.d();
    const t = (this.income() ? d?.entradas : d?.salidas) ?? 0;
    return t ? Math.round((total / t) * 100) : 0;
  }
}
